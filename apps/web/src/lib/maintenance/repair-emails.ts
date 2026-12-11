import { and, desc, eq } from "drizzle-orm";
import { getTenant } from "@repo/config/server";
import { db } from "@/lib/db";
import { agencyEq, ensureAgency } from "@/lib/db/agency-scope";
import { contractors, landlords, properties, workOrders } from "@/lib/db/schema";
import { sendEmail } from "@/lib/email/send";
import { getOrCreateReplyToken, logEmail, replyAddressFor, type EmailParty } from "@/lib/db/queries/email";
import { renderRepairEmail, mailtoReply, type ReplyButton } from "@/lib/email/repair-email-template";
import { getTicketById } from "@/lib/db/queries/tickets";

/**
 * Emails about repairs to tenants, contractors and landlords. Each one has its
 * own reply address, so a reply comes back onto the repair (see inbound-replies.ts).
 */

const TZ = "Europe/London";

export function formatVisit(at: Date, timeGiven = true): string {
  const day = at.toLocaleDateString("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
  if (!timeGiven) return `${day} (time to be confirmed)`;
  const time = at
    .toLocaleTimeString("en-GB", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true })
    .replace(":00", "")
    .replace(" ", "");
  return `${day} at ${time}`;
}

function money(n: number | string | null | undefined): string | null {
  if (n == null || n === "") return null;
  const v = Number(n);
  return Number.isFinite(v) ? `£${v.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : null;
}

function agencyName(): string {
  return getTenant().name;
}

function agencyContactEmail(): string | undefined {
  return getTenant().site.contact.email || undefined;
}

/** Short reference shown in subjects, e.g. "R-3F2A". */
export function repairRef(ticketId: string): string {
  return `R-${ticketId.replace(/-/g, "").slice(0, 4).toUpperCase()}`;
}

interface PartyEmail {
  branchId: string;
  ticketId: string;
  propertyId: string;
  workOrderId?: string | null;
  partyType: Exclude<EmailParty, "unknown">;
  partyId?: string | null;
  to: string;
  subject: string;
  build: (replyAddress: string | null) => { html: string; text: string };
  meta?: Record<string, unknown>;
}

export type SendOutcome = { sent: true } | { sent: false; reason: string };

/** Send with a reply address for this repair, and keep a copy in the email history. */
async function sendPartyEmail(e: PartyEmail): Promise<SendOutcome> {
  const token = await getOrCreateReplyToken({
    branchId: e.branchId,
    ticketId: e.ticketId,
    workOrderId: e.workOrderId,
    partyType: e.partyType,
    partyId: e.partyId,
    email: e.to,
  });
  const replyAddress = replyAddressFor(token);
  const { html, text } = e.build(replyAddress);
  const result = await sendEmail({
    to: e.to,
    subject: e.subject,
    text,
    html,
    replyTo: replyAddress ?? agencyContactEmail(),
  });
  await logEmail({
    branchId: e.branchId,
    direction: "out",
    status: result.ok ? "sent" : "failed",
    partyType: e.partyType,
    partyId: e.partyId,
    toEmail: e.to,
    subject: e.subject,
    bodyText: text,
    propertyId: e.propertyId,
    ticketId: e.ticketId,
    workOrderId: e.workOrderId ?? null,
    providerId: result.ok ? (result.id ?? null) : null,
    error: result.ok ? null : result.error,
    meta: e.meta,
  }).catch((err) => console.error("[repair-emails] log failed", err));
  if (!result.ok) {
    console.warn("[repair-emails] not sent:", result.error);
    return { sent: false, reason: result.error };
  }
  return { sent: true };
}

async function loadJob(workOrderId: string) {
  await ensureAgency();
  const [row] = await db
    .select({ workOrder: workOrders, contractor: contractors })
    .from(workOrders)
    .leftJoin(contractors, eq(workOrders.contractorId, contractors.id))
    .where(and(eq(workOrders.id, workOrderId), agencyEq(workOrders.agencyId)))
    .limit(1);
  if (!row) return null;
  const ticket = await getTicketById(row.workOrder.ticketId);
  if (!ticket) return null;
  return { ...row, ticket };
}

const REPLY_HELP_CONTRACTOR =
  "You don't need an account. Just reply to this email:\n" +
  "• to take the job, say yes and when you can go, e.g. \"Yes, Tuesday 10am\"\n" +
  "• if you can't do it, say no\n" +
  "• when it's finished, say done with your invoice amount, e.g. \"Done, £120\", and attach photos or your invoice";

/** The job email to the contractor: details, access, and how to answer by replying. */
export async function emailContractorJob(
  workOrderId: string,
  opts: { kind?: "new" | "updated" | "not_done"; note?: string } = {}
): Promise<SendOutcome> {
  const job = await loadJob(workOrderId);
  if (!job) return { sent: false, reason: "not-found" };
  const { workOrder: wo, contractor, ticket } = job;
  if (!contractor) return { sent: false, reason: "no-contractor" };
  if (!contractor.email) return { sent: false, reason: "no-email" };

  const ref = repairRef(ticket.ticket.id);
  const updated = opts.kind === "updated" || opts.kind === "not_done";
  const notDone = opts.kind === "not_done";
  const subject = `${notDone ? "Job not finished" : updated ? "Job updated" : "New job"}: ${ticket.ticket.summary} (${ref})`;
  const tenantName = [ticket.renterFirstName, ticket.renterLastName].filter(Boolean).join(" ");
  const details = [
    { label: "Property", value: ticket.propertyAddress },
    { label: "Problem", value: ticket.ticket.summary },
    ...(ticket.ticket.description ? [{ label: "Details", value: ticket.ticket.description.slice(0, 1000) }] : []),
    ...(ticket.ticket.locationArea ? [{ label: "Where", value: ticket.ticket.locationArea }] : []),
    ...(ticket.ticket.isEmergency ? [{ label: "Priority", value: "Emergency: please attend as soon as you can" }] : []),
    { label: "Visit", value: wo.scheduledFor ? formatVisit(wo.scheduledFor) : "Please tell us when you can go" },
    ...(money(wo.costEstimate) ? [{ label: "Agreed estimate", value: money(wo.costEstimate)! }] : []),
    ...(tenantName || ticket.renterPhone
      ? [{ label: "Tenant", value: [tenantName, ticket.renterPhone].filter(Boolean).join(", ") }]
      : []),
    { label: "Reference", value: ref },
  ];

  return sendPartyEmail({
    branchId: wo.branchId,
    ticketId: ticket.ticket.id,
    propertyId: ticket.ticket.propertyId,
    workOrderId: wo.id,
    partyType: "contractor",
    partyId: contractor.id,
    to: contractor.email,
    subject,
    meta: { kind: "contractor_job" },
    build: (reply) => {
      const buttons: ReplyButton[] = reply
        ? [
            { label: "Accept job", href: mailtoReply(reply, `ACCEPT ${ref}`, "Yes, I can do this on (day and time): ") },
            { label: "Can't do it", href: mailtoReply(reply, `DECLINE ${ref}`, "Sorry, I can't take this job."), tone: "plain" },
            { label: "Job done", href: mailtoReply(reply, `DONE ${ref}`, "Job done. Invoice amount: £"), tone: "plain" },
          ]
        : [];
      return renderRepairEmail({
        agencyName: agencyName(),
        heading: notDone
          ? "This job isn't finished yet"
          : updated
            ? "A job you have with us has changed"
            : "We have a job for you",
        paragraphs: [
          `Hello ${contractor.name},`,
          notDone
            ? "We've checked the job and it still needs some work. Please let us know when you can go back."
            : updated
              ? "Here are the latest details for this job."
              : "Could you take on this repair for us?",
          ...(opts.note ? [opts.note] : []),
        ],
        details,
        buttons,
        footnote: reply
          ? REPLY_HELP_CONTRACTOR
          : `Please reply to ${agencyContactEmail() ?? "us"} to accept, decline or tell us when it's done.`,
      });
    },
  });
}

/** Staff posted an update on a repair: send it to the tenant who reported it. */
export async function emailTenantUpdate(ticketId: string, message: string): Promise<SendOutcome> {
  const ticket = await getTicketById(ticketId);
  if (!ticket) return { sent: false, reason: "not-found" };
  if (!ticket.renterEmail) return { sent: false, reason: "no-email" };
  const ref = repairRef(ticketId);
  return sendPartyEmail({
    branchId: ticket.ticket.branchId,
    ticketId,
    propertyId: ticket.ticket.propertyId,
    partyType: "tenant",
    partyId: ticket.renterId,
    to: ticket.renterEmail,
    subject: `Update on your repair: ${ticket.ticket.summary} (${ref})`,
    meta: { kind: "tenant_update" },
    build: (reply) =>
      renderRepairEmail({
        agencyName: agencyName(),
        heading: "An update on your repair",
        paragraphs: [
          `Hello ${ticket.renterFirstName ?? "there"},`,
          message,
        ],
        details: [
          { label: "Repair", value: ticket.ticket.summary },
          { label: "Property", value: ticket.propertyAddress },
        ],
        footnote: reply
          ? "You can reply to this email to answer us or send photos. Your reply goes straight onto this repair."
          : undefined,
      }),
  });
}

/** The ticket was closed because the work is done. A reply reopens it. */
export async function emailTenantFixed(ticketId: string): Promise<SendOutcome> {
  return emailTenantUpdate(
    ticketId,
    "Good news: we've marked this repair as fixed. If it's still a problem, just reply to this email and we'll pick it up again."
  );
}

/** Tell the tenant when a contractor has booked a visit. */
export async function emailTenantVisitBooked(ticketId: string, at: Date, timeGiven: boolean, contractorName?: string | null) {
  const when = formatVisit(at, timeGiven);
  return emailTenantUpdate(
    ticketId,
    `${contractorName ? `${contractorName} is` : "A contractor is"} booked to visit on ${when}. ` +
      "If that time doesn't work for you, please reply to this email and we'll rearrange."
  );
}

/** A quote over the approval limit: ask the landlord to approve or decline by replying. */
export async function emailLandlordApproval(workOrderId: string): Promise<SendOutcome> {
  const job = await loadJob(workOrderId);
  if (!job) return { sent: false, reason: "not-found" };
  const { workOrder: wo, contractor, ticket } = job;
  const [landlord] = await db
    .select({ landlord: landlords })
    .from(properties)
    .innerJoin(landlords, eq(properties.landlordId, landlords.id))
    .where(and(eq(properties.id, ticket.ticket.propertyId), agencyEq(properties.agencyId)))
    .limit(1);
  if (!landlord?.landlord.email) return { sent: false, reason: "no-landlord-email" };
  const l = landlord.landlord;
  const ref = repairRef(ticket.ticket.id);
  const charge = money(wo.clientCharge ?? wo.costEstimate);

  return sendPartyEmail({
    branchId: wo.branchId,
    ticketId: ticket.ticket.id,
    propertyId: ticket.ticket.propertyId,
    workOrderId: wo.id,
    partyType: "landlord",
    partyId: l.id,
    to: l.email!,
    subject: `Please approve a repair: ${ticket.ticket.summary} (${ref})`,
    meta: { kind: "landlord_approval" },
    build: (reply) =>
      renderRepairEmail({
        agencyName: agencyName(),
        heading: "A repair needs your approval",
        paragraphs: [
          `Hello ${l.firstName},`,
          "We have a quote for a repair at your property. Because it is over your approval limit, we need your go-ahead before the work starts.",
        ],
        details: [
          { label: "Property", value: ticket.propertyAddress },
          { label: "Repair", value: ticket.ticket.summary },
          ...(ticket.ticket.description ? [{ label: "Details", value: ticket.ticket.description.slice(0, 600) }] : []),
          ...(contractor ? [{ label: "Contractor", value: contractor.name }] : []),
          ...(charge ? [{ label: "Cost", value: charge }] : []),
          { label: "Reference", value: ref },
        ],
        buttons: reply
          ? [
              { label: "Approve", href: mailtoReply(reply, `APPROVE ${ref}`, "I approve this repair.") },
              { label: "Decline", href: mailtoReply(reply, `DECLINE ${ref}`, "I don't approve this repair because: "), tone: "plain" },
            ]
          : [],
        footnote: reply
          ? "Reply \"approve\" or \"decline\" to this email, or press a button above. You can also reply with questions."
          : `Please reply to ${agencyContactEmail() ?? "us"} to approve or decline.`,
      }),
  });
}

/** A short "we got it" reply, so the sender knows what we understood. */
export async function sendReplyConfirmation(opts: {
  branchId: string;
  ticketId: string;
  propertyId: string;
  workOrderId?: string | null;
  partyType: Exclude<EmailParty, "unknown">;
  partyId?: string | null;
  to: string;
  subject: string;
  lines: string[];
}): Promise<SendOutcome> {
  return sendPartyEmail({
    ...opts,
    subject: opts.subject.startsWith("Re:") ? opts.subject : `Re: ${opts.subject}`,
    meta: { kind: "reply_confirmation" },
    build: () =>
      renderRepairEmail({
        agencyName: agencyName(),
        heading: "Thanks, we've got your reply",
        paragraphs: opts.lines,
        footnote: "If we've got anything wrong, just reply to this email.",
      }),
  });
}

/** The latest job on a repair, used when a tenant reply needs a staff owner. */
export async function latestWorkOrderAssignee(ticketId: string): Promise<string | null> {
  await ensureAgency();
  const [row] = await db
    .select({ assignee: workOrders.assigneeStaffId })
    .from(workOrders)
    .where(and(eq(workOrders.ticketId, ticketId), agencyEq(workOrders.agencyId)))
    .orderBy(desc(workOrders.createdAt))
    .limit(1);
  return row?.assignee ?? null;
}
