import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { getTenant } from "@repo/config/server";
import { db } from "@/lib/db";
import { agencyEq, ensureAgency } from "@/lib/db/agency-scope";
import { activityLog, properties, renters, tenancies, tickets } from "@/lib/db/schema";
import { getBranchWithSettings } from "@/lib/db/queries";
import { logActivity } from "@/lib/db/queries/activity";
import { logEmail } from "@/lib/db/queries/email";
import { isOutboundEmailConfigured, sendEmail } from "@/lib/email/send";
import { renderRepairEmail } from "@/lib/email/repair-email-template";

/**
 * Review requests, off by default (Settings > Notifications). The day after a
 * tenant's repair is finished, and two weeks after a tenancy starts. Each tenant
 * is asked at most once every 6 months, and only real tenants with an email.
 */

const ONCE_EVERY_DAYS = 182;
const DAY = 86_400_000;

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function reviewEmail(input: { firstName: string; agencyName: string; url: string; reason: "repair" | "move_in"; address: string }) {
  const opener =
    input.reason === "repair"
      ? `We hope the repair at ${input.address} has sorted things out.`
      : `We hope you're settling in well at ${input.address}.`;
  return renderRepairEmail({
    agencyName: input.agencyName,
    heading: "How did we do?",
    paragraphs: [
      `Hi ${input.firstName},`,
      opener,
      `If you have a minute, a short review really helps a local business like ours. It only takes a couple of taps.`,
      `If something isn't right, just reply to this email and we'll put it right.`,
    ],
    buttons: [{ label: "Leave a review", href: input.url }],
    footnote: "We only ask once in a while. You don't need to do anything if you'd rather not.",
  });
}

export async function sendReviewRequests(branchId: string, now = new Date()) {
  const branch = await getBranchWithSettings(branchId);
  const cfg = branch?.settings.review_requests;
  if (!cfg?.enabled || !cfg.url) return { skipped: "off" as const, sent: 0 };
  if (!isOutboundEmailConfigured()) return { skipped: "email_not_configured" as const, sent: 0 };
  await ensureAgency();

  type Candidate = { renterId: string; reason: "repair" | "move_in"; refId: string; propertyId: string; address: string };
  const candidates: Candidate[] = [];

  if (cfg.after_repair !== false) {
    // Finished between 1 and 3 days ago, so a late status change still gets one.
    const rows = await db
      .select({ id: tickets.id, renterId: tickets.reportedById, propertyId: tickets.propertyId, address: properties.displayAddress })
      .from(tickets)
      .innerJoin(properties, eq(tickets.propertyId, properties.id))
      .where(
        and(
          agencyEq(tickets.agencyId),
          eq(tickets.branchId, branchId),
          eq(tickets.status, "completed"),
          eq(tickets.reportedByType, "tenant"),
          gte(tickets.updatedAt, new Date(now.getTime() - 3 * DAY)),
          lte(tickets.updatedAt, new Date(now.getTime() - DAY))
        )
      );
    for (const r of rows) {
      if (r.renterId) candidates.push({ renterId: r.renterId, reason: "repair", refId: r.id, propertyId: r.propertyId, address: r.address });
    }
  }

  if (cfg.after_move_in !== false) {
    const rows = await db
      .select({ id: tenancies.id, renterId: tenancies.primaryRenterId, propertyId: tenancies.propertyId, address: properties.displayAddress })
      .from(tenancies)
      .innerJoin(properties, eq(tenancies.propertyId, properties.id))
      .where(
        and(
          agencyEq(tenancies.agencyId),
          eq(tenancies.branchId, branchId),
          eq(tenancies.status, "active"),
          gte(tenancies.startDate, isoDay(new Date(now.getTime() - 21 * DAY))),
          lte(tenancies.startDate, isoDay(new Date(now.getTime() - 14 * DAY)))
        )
      );
    for (const r of rows) {
      if (r.renterId) candidates.push({ renterId: r.renterId, reason: "move_in", refId: r.id, propertyId: r.propertyId, address: r.address });
    }
  }
  if (!candidates.length) return { sent: 0 };

  const renterIds = [...new Set(candidates.map((c) => c.renterId))];
  const [people, recent] = await Promise.all([
    db
      .select({ id: renters.id, email: renters.email, firstName: renters.firstName })
      .from(renters)
      .where(and(agencyEq(renters.agencyId), inArray(renters.id, renterIds))),
    db
      .select({ entityId: activityLog.entityId })
      .from(activityLog)
      .where(
        and(
          agencyEq(activityLog.agencyId),
          eq(activityLog.action, "review_requested"),
          inArray(activityLog.entityId, renterIds),
          gte(activityLog.createdAt, new Date(now.getTime() - ONCE_EVERY_DAYS * DAY))
        )
      ),
  ]);
  const askedRecently = new Set(recent.map((r) => r.entityId));
  const agencyName = getTenant().name;
  let sent = 0;
  const failed: string[] = [];
  for (const c of candidates) {
    if (askedRecently.has(c.renterId)) continue;
    const person = people.find((p) => p.id === c.renterId);
    if (!person?.email) continue;
    askedRecently.add(c.renterId);
    const { html, text } = reviewEmail({ firstName: person.firstName, agencyName, url: cfg.url, reason: c.reason, address: c.address });
    const subject = `How did we do, ${person.firstName}?`;
    const result = await sendEmail({ to: person.email, subject, html, text, replyTo: getTenant().site.contact.email || undefined });
    await logEmail({
      branchId,
      direction: "out",
      status: result.ok ? "sent" : "failed",
      partyType: "tenant",
      partyId: c.renterId,
      toEmail: person.email,
      subject,
      bodyText: text,
      propertyId: c.propertyId,
      ticketId: c.reason === "repair" ? c.refId : null,
      providerId: result.ok ? result.id ?? null : null,
      error: result.ok ? null : result.error,
      meta: { kind: "review_request", reason: c.reason },
    }).catch(() => null);
    if (!result.ok) {
      failed.push(`${person.email}: ${result.error}`);
      continue;
    }
    await logActivity(null, {
      branchId,
      entityType: "renter",
      entityId: c.renterId,
      propertyId: c.propertyId,
      action: "review_requested",
      summary: `Review request emailed (${c.reason === "repair" ? "after a repair" : "after moving in"})`,
    });
    sent++;
  }
  return { sent, ...(failed.length ? { failed } : {}) };
}
