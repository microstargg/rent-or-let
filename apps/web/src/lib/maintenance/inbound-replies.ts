import { put } from "@vercel/blob";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { agencyEq, ensureAgency } from "@/lib/db/agency-scope";
import { contractors, workOrders } from "@/lib/db/schema";
import {
  addTicketMessage,
  approveWorkOrder,
  attachDocumentToTicket,
  getTicketById,
  updateTicketStatus,
  updateWorkOrder,
} from "@/lib/db/queries/tickets";
import { notify, notifyStaff, type NotificationInput } from "@/lib/db/queries/notifications";
import { findReplyToken, updateEmailMeta } from "@/lib/db/queries/email";
import {
  downloadAttachments,
  isAutoReply,
  looksSpoofed,
  type DownloadedAttachment,
  type ReceivedEmail,
} from "@/lib/email/inbound/resend";
import { parseApprovalReply, parseContractorReply, stripQuotedReply } from "@/lib/email/inbound/reply-parse";
import {
  emailTenantVisitBooked,
  formatVisit,
  latestWorkOrderAssignee,
  repairRef,
  sendReplyConfirmation,
} from "@/lib/maintenance/repair-emails";

/**
 * Replies to repair emails (reply+<agency>.<token>@...). The token says which
 * repair, job and person the email was sent to. Plain-word replies from
 * contractors and landlords update the job; everything is kept on the repair.
 */

type ReplyToken = NonNullable<Awaited<ReturnType<typeof findReplyToken>>>;

export interface ReplyOutcome {
  routed: string;
  action?: string;
}

const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;

function money(n: number): string {
  return `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

async function saveAttachments(
  emailId: string,
  token: ReplyToken,
  opts: { invoiceLikely: boolean }
): Promise<{ photos: number; files: number }> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return { photos: 0, files: 0 };
  let downloaded: DownloadedAttachment[] = [];
  try {
    downloaded = await downloadAttachments(emailId, { maxBytes: MAX_ATTACHMENT_BYTES, maxFiles: 8 });
  } catch (err) {
    console.error("[inbound] attachments failed", err);
    return { photos: 0, files: 0 };
  }
  let photos = 0;
  let files = 0;
  for (const a of downloaded) {
    const isImage = a.contentType.startsWith("image/");
    const ext = (a.filename.split(".").pop() || (isImage ? "jpg" : "pdf")).toLowerCase().replace(/[^a-z0-9]/g, "");
    const blob = await put(`tickets/${token.ticketId}/email-${Date.now()}.${ext}`, Buffer.from(a.bytes), {
      access: "public",
      addRandomSuffix: true,
      contentType: a.contentType,
    });
    await attachDocumentToTicket({
      branchId: token.branchId,
      ticketId: token.ticketId,
      url: blob.url,
      filename: a.filename,
      kind: isImage ? "photo" : opts.invoiceLikely ? "invoice" : "document",
    });
    if (isImage) photos += 1;
    else files += 1;
  }
  return { photos, files };
}

async function mergeWorkOrderMeta(id: string, patch: Record<string, unknown>) {
  await ensureAgency();
  const [wo] = await db
    .select({ meta: workOrders.meta })
    .from(workOrders)
    .where(and(eq(workOrders.id, id), agencyEq(workOrders.agencyId)))
    .limit(1);
  const meta = typeof wo?.meta === "object" && wo.meta ? (wo.meta as Record<string, unknown>) : {};
  await db
    .update(workOrders)
    .set({ meta: { ...meta, ...patch } })
    .where(and(eq(workOrders.id, id), agencyEq(workOrders.agencyId)));
}

/** Tell whoever owns the job; with no owner, the admins. */
async function tellStaff(ticketId: string, n: NotificationInput) {
  const owner = await latestWorkOrderAssignee(ticketId);
  if (owner) await notify([owner], n, { instantEmail: true });
  else await notifyStaff("admins", n, { instantEmail: true });
}

function attachmentNote(saved: { photos: number; files: number }): string {
  const parts = [];
  if (saved.photos) parts.push(`${saved.photos} photo${saved.photos === 1 ? "" : "s"}`);
  if (saved.files) parts.push(`${saved.files} file${saved.files === 1 ? "" : "s"}`);
  return parts.length ? `\n\n(Attached: ${parts.join(", ")})` : "";
}

export async function handleRepairReply(
  token: ReplyToken,
  email: ReceivedEmail,
  emailLogId: string | null
): Promise<ReplyOutcome> {
  const ticket = await getTicketById(token.ticketId);
  if (!ticket) return { routed: "repair-missing" };

  const auto = isAutoReply(email);
  const fromRightPerson = email.from === token.email.toLowerCase();
  // Only act on replies from the address we wrote to, that are not robots or spoofs.
  const trusted = fromRightPerson && !auto && !looksSpoofed(email);
  const newText = stripQuotedReply(email.text) || email.text.trim();
  const ref = repairRef(ticket.ticket.id);
  const href = `/tickets/${ticket.ticket.id}`;

  if (auto) {
    return { routed: "auto-reply" };
  }

  const saved = await saveAttachments(email.id, token, {
    invoiceLikely: token.partyType === "contractor",
  });
  const bodyForThread = (newText || "(no message)") + attachmentNote(saved);
  const senderLabel = !fromRightPerson ? ` (sent from ${email.from}, not the address we emailed)` : "";

  if (token.partyType === "tenant") {
    await addTicketMessage({
      branchId: token.branchId,
      ticketId: token.ticketId,
      senderType: "renter",
      senderId: token.partyId,
      channel: "email",
      body: bodyForThread + senderLabel,
    });
    await tellStaff(token.ticketId, {
      type: "email_reply",
      title: `Tenant replied: ${ticket.ticket.summary}`,
      body: `${ticket.propertyAddress}: ${newText.slice(0, 140)}`,
      href,
      dedupeKey: `email:${email.id}`,
    });
    return { routed: "tenant" };
  }

  const workOrderId = token.workOrderId;
  const [job] = workOrderId
    ? await db
        .select({ workOrder: workOrders, contractorName: contractors.name })
        .from(workOrders)
        .leftJoin(contractors, eq(workOrders.contractorId, contractors.id))
        .where(and(eq(workOrders.id, workOrderId), agencyEq(workOrders.agencyId)))
        .limit(1)
    : [];

  const senderType = token.partyType;
  await addTicketMessage({
    branchId: token.branchId,
    ticketId: token.ticketId,
    senderType,
    senderId: token.partyId,
    // Contractor and landlord emails are for the team, not the tenant portal.
    channel: "internal",
    body: bodyForThread + senderLabel,
  });

  const confirm = async (lines: string[]) =>
    sendReplyConfirmation({
      branchId: token.branchId,
      ticketId: token.ticketId,
      propertyId: ticket.ticket.propertyId,
      workOrderId,
      partyType: senderType as "contractor" | "landlord",
      partyId: token.partyId,
      to: token.email,
      subject: email.subject || `${ticket.ticket.summary} (${ref})`,
      lines,
    }).catch((err) => console.error("[inbound] confirmation failed", err));

  const needsALook = async (why: string) => {
    await tellStaff(token.ticketId, {
      type: "email_reply",
      title: `${senderType === "contractor" ? "Contractor" : "Landlord"} replied: ${ticket.ticket.summary}`,
      body: `${why} "${newText.slice(0, 120)}"`,
      href,
      dedupeKey: `email:${email.id}`,
    });
  };

  const record = async (action: string, detail: Record<string, unknown> = {}) => {
    if (emailLogId) await updateEmailMeta(emailLogId, { action, ...detail }).catch(() => {});
  };

  // The job may have moved on (another contractor, or deleted).
  const contractorStillOnJob =
    senderType !== "contractor" || (job && job.workOrder.contractorId === token.partyId);

  if (!job || !trusted || !contractorStillOnJob) {
    const why = !job
      ? "The job no longer exists."
      : !contractorStillOnJob
        ? "They are no longer on this job, so nothing was changed."
        : "It came from a different address, so nothing was changed automatically.";
    await needsALook(why);
    await record("needs_review", { why });
    return { routed: senderType, action: "needs_review" };
  }

  const wo = job.workOrder;

  // "Thanks!" after our confirmation: keep it on the thread, nothing to do.
  if (/^(many )?(thanks|thank you|cheers|ta|great|perfect|lovely|brilliant)( (very much|again|a lot|mate))?[!. ]*$/i.test(newText.trim())) {
    await record("thanks");
    return { routed: senderType, action: "thanks" };
  }

  if (senderType === "landlord") {
    const answer = parseApprovalReply({ subject: email.subject, text: email.text });
    if (wo.status !== "awaiting_approval" || answer === "unknown") {
      await needsALook(wo.status !== "awaiting_approval" ? "The job wasn't waiting for approval." : "We couldn't tell if it's a yes or a no.");
      await confirm(["Thanks for your reply. We've passed it to the team and someone will get back to you."]);
      await record("needs_review");
      return { routed: "landlord", action: "needs_review" };
    }
    if (answer === "approve") {
      await approveWorkOrder(wo.id);
      await mergeWorkOrderMeta(wo.id, { landlord_response: { action: "approved", at: new Date().toISOString(), via: "email" } });
      await tellStaff(token.ticketId, {
        type: "email_reply",
        title: `Landlord approved: ${ticket.ticket.summary}`,
        body: `${ticket.propertyAddress}. The job can go ahead.`,
        href,
        dedupeKey: `email:${email.id}`,
      });
      await confirm([`Thanks, you've approved the repair "${ticket.ticket.summary}" at ${ticket.propertyAddress}. We'll book the work in.`]);
      await record("approved");
      return { routed: "landlord", action: "approved" };
    }
    await mergeWorkOrderMeta(wo.id, { landlord_response: { action: "declined", at: new Date().toISOString(), via: "email" } });
    await tellStaff(token.ticketId, {
      type: "email_reply",
      title: `Landlord declined: ${ticket.ticket.summary}`,
      body: `${ticket.propertyAddress}: "${newText.slice(0, 120)}"`,
      href,
      dedupeKey: `email:${email.id}`,
    });
    await confirm([
      `Thanks, we've noted that you don't approve the repair "${ticket.ticket.summary}". Someone from the team will be in touch about what happens next.`,
      "Please remember that some repairs are a legal duty for landlords, so we may need to talk it through with you.",
    ]);
    await record("declined");
    return { routed: "landlord", action: "declined" };
  }

  // Contractor
  const reply = parseContractorReply({ subject: email.subject, text: email.text });
  const now = new Date().toISOString();

  if (reply.action === "decline") {
    await updateWorkOrder(wo.id, { contractorId: null, status: "draft" }, { notifyContractor: false });
    await mergeWorkOrderMeta(wo.id, {
      contractor_response: { action: "declined", at: now, contractor: job.contractorName, via: "email" },
    });
    await tellStaff(token.ticketId, {
      type: "email_reply",
      title: `${job.contractorName ?? "Contractor"} can't do: ${ticket.ticket.summary}`,
      body: `${ticket.propertyAddress}. Pick another contractor.`,
      href,
      dedupeKey: `email:${email.id}`,
    });
    await confirm(["Thanks for letting us know you can't take this job. We've taken you off it, so there's nothing else you need to do."]);
    await record("declined");
    return { routed: "contractor", action: "declined" };
  }

  if (reply.action === "done") {
    const patch: Parameters<typeof updateWorkOrder>[1] = {};
    if (reply.amount != null && wo.finalCost == null) patch.finalCost = reply.amount;
    if (Object.keys(patch).length) await updateWorkOrder(wo.id, patch, { notifyContractor: false });
    await mergeWorkOrderMeta(wo.id, {
      contractor_response: { action: "done", at: now, amount: reply.amount, via: "email" },
    });
    await tellStaff(token.ticketId, {
      type: "email_reply",
      title: `Job done, please check: ${ticket.ticket.summary}`,
      body: `${job.contractorName ?? "The contractor"} says it's finished${reply.amount != null ? `, invoice ${money(reply.amount)}` : ""}. Check it and mark it complete.`,
      href,
      dedupeKey: `email:${email.id}`,
    });
    await confirm([
      "Thanks, we've recorded that the job is finished.",
      ...(reply.amount != null ? [`Invoice amount: ${money(reply.amount)}.`] : ["If you haven't yet, please reply with your invoice amount or attach your invoice."]),
      ...(saved.photos || saved.files ? ["We've saved the files you attached."] : []),
      "The team will check everything and let you know if anything else is needed.",
    ]);
    await record("done", { amount: reply.amount });
    return { routed: "contractor", action: "done" };
  }

  if (reply.action === "accept") {
    const patch: Parameters<typeof updateWorkOrder>[1] = {};
    if (reply.visitAt) patch.scheduledFor = reply.visitAt;
    // A price before the job is a quote. Over the approval limit, the landlord is asked.
    if (reply.amount != null && wo.costEstimate == null) patch.costEstimate = reply.amount;
    if (wo.status === "draft") patch.status = "assigned";
    let blockedForApproval = false;
    if (Object.keys(patch).length) {
      const res = await updateWorkOrder(wo.id, patch, { notifyContractor: false });
      blockedForApproval = Boolean(res?.blockedForApproval);
    }
    await mergeWorkOrderMeta(wo.id, {
      contractor_response: {
        action: "accepted",
        at: now,
        visit_at: reply.visitAt?.toISOString() ?? null,
        quote: reply.amount,
        via: "email",
      },
    });
    if (reply.visitAt && (ticket.ticket.status === "new" || ticket.ticket.status === "triaged")) {
      await updateTicketStatus(ticket.ticket.id, "scheduled");
    }
    if (reply.visitAt && !blockedForApproval) {
      await emailTenantVisitBooked(ticket.ticket.id, reply.visitAt, reply.visitTimeGiven, job.contractorName).catch((err) =>
        console.error("[inbound] tenant visit email failed", err)
      );
    }
    await tellStaff(token.ticketId, {
      type: "email_reply",
      title: `${job.contractorName ?? "Contractor"} accepted: ${ticket.ticket.summary}`,
      body: [
        ticket.propertyAddress,
        reply.visitAt ? `Visit ${formatVisit(reply.visitAt, reply.visitTimeGiven)}` : "No visit date yet",
        reply.amount != null ? `quote ${money(reply.amount)}` : null,
        blockedForApproval ? "waiting for landlord approval" : null,
      ]
        .filter(Boolean)
        .join(", "),
      href,
      dedupeKey: `email:${email.id}`,
    });
    await confirm([
      "Thanks, we've recorded that you've accepted the job.",
      reply.visitAt
        ? `Visit: ${formatVisit(reply.visitAt, reply.visitTimeGiven)}. We've let the tenant know.`
        : "Please reply with the day and time you can go, e.g. \"Tuesday 10am\".",
      ...(reply.amount != null ? [`Your quote: ${money(reply.amount)}.`] : []),
      ...(blockedForApproval
        ? ["This quote needs the landlord's approval first. Please don't start until we confirm."]
        : []),
      "When the job is finished, reply \"done\" with your invoice amount and attach any photos.",
    ]);
    await record("accepted", { visit_at: reply.visitAt?.toISOString() ?? null, amount: reply.amount });
    return { routed: "contractor", action: "accepted" };
  }

  await needsALook("We couldn't tell what they meant.");
  await confirm(["Thanks for your reply. We've passed it to the team and someone will get back to you if needed."]);
  await record("needs_review");
  return { routed: "contractor", action: "needs_review" };
}
