import { NextResponse } from "next/server";
import { getAgencyBySlug, runWithAgencyAsync, type Agency } from "@repo/config/server";
import { bindAgencyFromRequest } from "@/lib/agency";
import { insertComplaint, insertEnquiry } from "@/lib/db/queries";
import {
  createTicket,
  findBranchByMaintenanceToken,
  getRenterByEmail,
  getActiveTenancyForRenter,
  getTicketById,
} from "@/lib/db/queries";
import { notifyStaff } from "@/lib/db/queries/notifications";
import { findReplyToken, logEmail, matchSender, parseReplyAddress } from "@/lib/db/queries/email";
import {
  fetchReceivedEmail,
  isAutoReply,
  parseAddress,
  verifySvixSignature,
  type ReceivedEmail,
  type ReceivedWebhookData,
} from "@/lib/email/inbound/resend";
import { stripQuotedReply } from "@/lib/email/inbound/reply-parse";
import { handleRepairReply } from "@/lib/maintenance/inbound-replies";
import { handleBankStatementEmail, parseBankInboxAddress } from "@/lib/bank-feed/email-in";

/**
 * Resend "email.received" webhook. Three kinds of address:
 *   reply+<agency>.<token>@  replies to repair emails (tenant, contractor, landlord)
 *   maintenance+<token>@     a tenant reporting a new repair
 *   bank+<agency>.<token>@   a bank statement file from Finance staff
 *   anything else            the shared inbox: filed against the tenant, landlord or
 *                            contractor who sent it, or kept as an enquiry/complaint
 */

export const maxDuration = 60;

function list(v: string[] | string | undefined): string[] {
  if (!v) return [];
  return Array.isArray(v) ? v : [v];
}

function extractMaintenanceToken(addresses: string[]): string | null {
  for (const a of addresses) {
    const match = a.match(/maintenance\+([^@]+)@/i);
    if (match) return match[1];
  }
  return null;
}

/** Older payloads (and tests) carry the body in the webhook itself. */
function emailFromPayload(data: ReceivedWebhookData & { text?: string; html?: string }): ReceivedEmail {
  const from = parseAddress(data.from);
  return {
    id: data.email_id ?? data.message_id ?? `local-${Date.now()}`,
    from: from.email,
    fromName: from.name,
    to: list(data.to),
    subject: data.subject ?? "",
    text: data.text ?? "",
    html: data.html ?? null,
    headers: {},
    authentication: null,
    attachments: [],
  };
}

async function loadEmail(data: ReceivedWebhookData & { text?: string; html?: string }): Promise<ReceivedEmail> {
  if (data.email_id && process.env.RESEND_API_KEY?.trim() && data.text === undefined) {
    return fetchReceivedEmail(data.email_id);
  }
  return emailFromPayload(data);
}

export async function POST(request: Request) {
  const raw = await request.text();

  const secret = process.env.RESEND_WEBHOOK_SECRET?.trim();
  if (secret) {
    const ok = verifySvixSignature({
      secret,
      body: raw,
      id: request.headers.get("svix-id"),
      timestamp: request.headers.get("svix-timestamp"),
      signature: request.headers.get("svix-signature"),
    });
    if (!ok) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  } else if (process.env.VERCEL_ENV === "production") {
    // Without the secret anyone could post fake repairs or approvals.
    console.error("[inbound] RESEND_WEBHOOK_SECRET is not set; refusing inbound email");
    return NextResponse.json({ error: "Inbound email is not configured" }, { status: 503 });
  }

  let payload: { type?: string; data?: ReceivedWebhookData & { text?: string; html?: string } };
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  if (payload.type && payload.type !== "email.received") {
    return NextResponse.json({ success: true, ignored: payload.type });
  }
  const data = payload.data;
  if (!data?.from) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });

  const recipients = [...list(data.to), ...list(data.cc)];
  const reply = recipients.map(parseReplyAddress).find((r) => r !== null) ?? null;
  const bankInbox = recipients.map(parseBankInboxAddress).find((r) => r !== null) ?? null;

  let agency: Agency;
  try {
    agency = bankInbox
      ? getAgencyBySlug(bankInbox.agency)
      : reply
        ? getAgencyBySlug(reply.agency)
        : bindAgencyFromRequest(request);
  } catch {
    return NextResponse.json({ success: true, routed: "unknown-agency" });
  }

  // Statements go straight to the import, never to the shared inbox.
  if (bankInbox) {
    try {
      const result = await runWithAgencyAsync(agency, async () =>
        handleBankStatementEmail(await loadEmail(data), bankInbox.token)
      );
      return NextResponse.json({ success: true, ...result });
    } catch (error) {
      console.error("Bank statement email error:", error);
      // Re-importing is safe (lines already imported are skipped), so let Resend retry.
      return NextResponse.json({ error: "Processing failed" }, { status: 500 });
    }
  }

  try {
    const result = await runWithAgencyAsync(agency, () => route(data, recipients, reply?.token ?? null));
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("Inbound email error:", error);
    // 500 makes Resend retry; the email log stops a retry from acting twice.
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}

async function route(
  data: ReceivedWebhookData & { text?: string; html?: string },
  recipients: string[],
  replyToken: string | null
): Promise<Record<string, unknown>> {
  const email = await loadEmail(data);
  const senderName = email.fromName || email.from;
  const toEmail = recipients[0] ?? "";

  // 1. Replies to repair emails
  if (replyToken) {
    const token = await findReplyToken(replyToken);
    if (token) {
      const logId = await logEmail({
        branchId: token.branchId,
        direction: "in",
        status: "received",
        partyType: token.partyType as "tenant" | "landlord" | "contractor",
        partyId: token.partyId,
        fromEmail: email.from,
        toEmail,
        subject: email.subject || "(no subject)",
        bodyText: email.text,
        ticketId: token.ticketId,
        workOrderId: token.workOrderId,
        propertyId: (await getTicketById(token.ticketId))?.ticket.propertyId ?? null,
        providerId: email.id,
      });
      if (!logId) return { routed: "duplicate" };
      return { ...(await handleRepairReply(token, email, logId)) };
    }
    // Unknown token: treat it like any other email to the shared inbox.
  }

  // 2. New repair reported by email
  const maintenanceToken = extractMaintenanceToken(recipients);
  if (maintenanceToken) {
    const branch = await findBranchByMaintenanceToken(maintenanceToken);
    if (branch) {
      const renter = await getRenterByEmail(email.from, branch.id);
      const tenancy = renter ? await getActiveTenancyForRenter(renter.id, branch.id) : null;
      if (renter && tenancy) {
        const logId = await logEmail({
          branchId: branch.id,
          direction: "in",
          status: "received",
          partyType: "tenant",
          partyId: renter.id,
          fromEmail: email.from,
          toEmail,
          subject: email.subject || "Maintenance request",
          bodyText: email.text,
          propertyId: tenancy.propertyId,
          providerId: email.id,
        });
        if (!logId) return { routed: "duplicate" };
        if (isAutoReply(email)) return { routed: "auto-reply" };
        await createTicket({
          branchId: branch.id,
          propertyId: tenancy.propertyId,
          tenancyId: tenancy.id,
          reportedByType: "tenant",
          reportedById: renter.id,
          source: "email",
          summary: email.subject || "Maintenance request",
          description: stripQuotedReply(email.text) || email.text,
        });
        return { routed: "ticket" };
      }
    }
    // Not a tenant we know: fall through so a person still sees it.
  }

  // 3. Shared inbox
  const sender = await matchSender(email.from);
  const logId = await logEmail({
    branchId: sender?.branchId ?? null,
    direction: "in",
    status: "received",
    partyType: sender?.partyType ?? "unknown",
    partyId: sender?.partyId ?? null,
    fromEmail: email.from,
    toEmail,
    subject: email.subject || "(no subject)",
    bodyText: email.text,
    propertyId: sender?.propertyId ?? null,
    providerId: email.id,
  });
  if (!logId) return { routed: "duplicate" };
  if (isAutoReply(email)) return { routed: "auto-reply" };

  const body = email.text || email.subject;
  const isComplaint =
    email.subject.toLowerCase().includes("complaint") || recipients.some((r) => r.toLowerCase().includes("complaints@"));

  if (isComplaint) {
    const slaDue = new Date();
    slaDue.setDate(slaDue.getDate() + 5);
    await insertComplaint({
      tenantName: sender?.name || senderName,
      tenantEmail: email.from,
      subject: email.subject || "Complaint",
      description: body,
      source: "email",
      slaDueAt: slaDue,
    });
    return { routed: "complaint" };
  }

  if (sender) {
    const who = { tenant: "Tenant", landlord: "Landlord", contractor: "Contractor" }[sender.partyType];
    const href =
      sender.partyType === "tenant"
        ? sender.propertyId
          ? `/properties/${sender.propertyId}?tab=emails`
          : `/renters/${sender.partyId}`
        : sender.partyType === "landlord"
          ? `/landlords/${sender.partyId}`
          : "/contractors";
    await notifyStaff(
      "everyone",
      {
        type: "email_received",
        title: `Email from ${who.toLowerCase()} ${sender.name}: ${email.subject || "(no subject)"}`,
        body: stripQuotedReply(email.text).slice(0, 160) || null,
        href,
        dedupeKey: `email:${email.id}`,
      },
      { instantEmail: false }
    );
    return { routed: `inbox-${sender.partyType}` };
  }

  await insertEnquiry({
    name: senderName,
    email: email.from,
    message: body,
    source: "email",
  });
  return { routed: "enquiry" };
}
