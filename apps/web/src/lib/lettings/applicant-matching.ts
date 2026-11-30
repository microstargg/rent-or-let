import { and, desc, eq, gte, isNotNull } from "drizzle-orm";
import { getAgency, getTenant } from "@repo/config/server";
import { db } from "@/lib/db";
import { agencyEq, ensureAgency } from "@/lib/db/agency-scope";
import { enquiries, properties } from "@/lib/db/schema";
import { logEmail } from "@/lib/db/queries/email";
import { logActivity, type Actor } from "@/lib/db/queries/activity";
import { sendEmail } from "@/lib/email/send";
import { renderRepairEmail } from "@/lib/email/repair-email-template";
import { getAppUrl } from "@/lib/app-url";
import { createUnsubscribeToken } from "@/lib/notifications/unsubscribe-token";
import {
  criteriaFromProperty,
  describeCriteria,
  parseCriteria,
  propertyMatches,
  type ApplicantCriteria,
  type MatchableProperty,
} from "./applicant-match";

export * from "./applicant-match";

/** Applicants stay on the register this long after their last enquiry. */
const REGISTER_DAYS = 120;
const MAX_HOMES_PER_EMAIL = 5;

export interface RegisteredApplicant {
  enquiryId: string;
  name: string;
  email: string;
  phone: string | null;
  enquiredAt: Date;
  criteria: ApplicantCriteria;
  summary: string;
}

/** Everyone on the register (enquired recently and told us what they want), newest first, one row per email. */
export async function listRegister(): Promise<RegisteredApplicant[]> {
  await ensureAgency();
  const since = new Date(Date.now() - REGISTER_DAYS * 86_400_000);
  const rows = await db
    .select({ e: enquiries })
    .from(enquiries)
    .where(and(agencyEq(enquiries.agencyId), isNotNull(enquiries.criteria), gte(enquiries.createdAt, since)))
    .orderBy(desc(enquiries.createdAt));
  const seen = new Set<string>();
  const out: RegisteredApplicant[] = [];
  for (const { e } of rows) {
    const criteria = parseCriteria(e.criteria);
    const key = e.email.trim().toLowerCase();
    if (!criteria || !key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      enquiryId: e.id,
      name: e.name,
      email: e.email,
      phone: e.phone,
      enquiredAt: e.createdAt,
      criteria,
      summary: describeCriteria(criteria),
    });
  }
  return out;
}

export async function applicantsForProperty(p: MatchableProperty) {
  const all = await listRegister();
  return all
    .filter((a) => propertyMatches(p, a.criteria))
    .map((a) => ({
      ...a,
      wantsAlerts: Boolean(a.criteria.alerts && !a.criteria.stopped_at),
      alreadySent: Boolean(a.criteria.alerted?.includes(p.id)),
    }));
}

function siteBase(): string | null {
  const agency = getAgency();
  const raw = agency.runtime.publicSiteUrl || agency.config.domain;
  if (!raw || !agency.runtime.features.website) return null;
  return (/^https?:\/\//.test(raw) ? raw : `https://${raw}`).replace(/\/$/, "");
}

type ListingRow = typeof properties.$inferSelect;

async function emailHomes(
  branchId: string,
  a: RegisteredApplicant,
  homes: ListingRow[]
): Promise<{ ok: boolean; error?: string }> {
  const agencyName = getTenant().name;
  const base = siteBase();
  const token = createUnsubscribeToken(getAgency().slug, `enquiry:${a.enquiryId}`);
  const stopUrl = token ? `${getAppUrl()}/api/v1/public/alerts?token=${encodeURIComponent(token)}` : null;
  const first = a.name.trim().split(/\s+/)[0] || "there";
  const subject =
    homes.length === 1
      ? `New to rent: ${homes[0].displayAddress}`
      : `${homes.length} new homes to rent that match what you're looking for`;
  const { html, text } = renderRepairEmail({
    agencyName,
    heading: homes.length === 1 ? "A home you might like" : "Homes you might like",
    paragraphs: [
      `Hi ${first},`,
      `You asked us to let you know when a home like this comes up (${a.summary}).`,
    ],
    details: homes.map((h) => ({
      label: `£${Number(h.pricePcm).toLocaleString("en-GB")} pcm`,
      value: `${h.displayAddress}\n${h.bedrooms} bed ${h.propertyType.replaceAll("_", " ")}${base ? `\n${base}/properties/${h.slug}` : ""}`,
    })),
    buttons: base && homes.length === 1 ? [{ label: "See the home and book a viewing", href: `${base}/properties/${homes[0].slug}` }] : [],
    footnote: `Reply to this email to ask a question or book a viewing.${stopUrl ? `\nNo longer looking? Stop these emails: ${stopUrl}` : ""}`,
  });
  const result = await sendEmail({
    to: a.email,
    subject,
    html,
    text,
    headers: stopUrl ? { "List-Unsubscribe": `<${stopUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : undefined,
  });
  await logEmail({
    branchId,
    direction: "out",
    status: result.ok ? "sent" : "failed",
    toEmail: a.email,
    subject,
    bodyText: text,
    propertyId: homes.length === 1 ? homes[0].id : null,
    providerId: result.ok ? result.id ?? null : null,
    error: result.ok ? null : result.error,
    meta: { kind: "new_home_alert", enquiry_id: a.enquiryId, property_ids: homes.map((h) => h.id) },
  }).catch(() => null);
  if (result.ok) {
    const alerted = Array.from(new Set([...(a.criteria.alerted ?? []), ...homes.map((h) => h.id)]));
    await db
      .update(enquiries)
      .set({ criteria: { ...a.criteria, alerted } })
      .where(and(eq(enquiries.id, a.enquiryId), agencyEq(enquiries.agencyId)));
  }
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

/**
 * Daily: email applicants who asked for alerts about available homes that match
 * and that they haven't been sent before. One email per person, up to five homes.
 */
export async function sendNewHomeAlerts(branchId: string) {
  await ensureAgency();
  const available = await db
    .select()
    .from(properties)
    .where(and(agencyEq(properties.agencyId), eq(properties.branchId, branchId), eq(properties.status, "available")));
  if (!available.length) return { emailed: 0, failed: 0 };
  const register = (await listRegister()).filter((a) => a.criteria.alerts && !a.criteria.stopped_at);
  let emailed = 0;
  let failed = 0;
  for (const a of register) {
    const homes = available
      .filter((p) => !a.criteria.alerted?.includes(p.id) && propertyMatches(p, a.criteria))
      .sort((x, y) => (y.publishedAt?.getTime() ?? 0) - (x.publishedAt?.getTime() ?? 0))
      .slice(0, MAX_HOMES_PER_EMAIL);
    if (!homes.length) continue;
    const r = await emailHomes(branchId, a, homes);
    if (r.ok) emailed++;
    else failed++;
  }
  return { emailed, failed };
}

/** "Email them now" on the property's Listing tab. */
export async function sendAlertsForProperty(actor: Actor | null, propertyId: string) {
  await ensureAgency();
  const [p] = await db
    .select()
    .from(properties)
    .where(and(eq(properties.id, propertyId), agencyEq(properties.agencyId)))
    .limit(1);
  if (!p) return null;
  const matches = (await applicantsForProperty(p)).filter((a) => a.wantsAlerts && !a.alreadySent);
  let emailed = 0;
  const failed: string[] = [];
  for (const a of matches) {
    const r = await emailHomes(p.branchId, a, [p]);
    if (r.ok) emailed++;
    else failed.push(`${a.email}: ${r.error}`);
  }
  await logActivity(actor, {
    entityType: "property",
    entityId: p.id,
    propertyId: p.id,
    branchId: p.branchId,
    action: "new_home_alert_sent",
    summary: `Emailed ${emailed} applicant${emailed === 1 ? "" : "s"} about this home`,
    meta: { failed: failed.length },
  }).catch(() => null);
  return { emailed, failed };
}

/** Stop link in the email. */
export async function stopAlerts(enquiryId: string) {
  await ensureAgency();
  const [row] = await db
    .select({ email: enquiries.email })
    .from(enquiries)
    .where(and(eq(enquiries.id, enquiryId), agencyEq(enquiries.agencyId)))
    .limit(1);
  if (!row) return false;
  // Every enquiry from the same address, so an older one doesn't start the emails again.
  const all = await db
    .select({ id: enquiries.id, criteria: enquiries.criteria })
    .from(enquiries)
    .where(and(agencyEq(enquiries.agencyId), eq(enquiries.email, row.email), isNotNull(enquiries.criteria)));
  for (const e of all) {
    const c = parseCriteria(e.criteria);
    if (!c) continue;
    await db
      .update(enquiries)
      .set({ criteria: { ...c, alerts: false, stopped_at: new Date().toISOString() } })
      .where(eq(enquiries.id, e.id));
  }
  return true;
}

export async function setEnquiryCriteria(enquiryId: string, criteria: ApplicantCriteria) {
  await ensureAgency();
  await db
    .update(enquiries)
    .set({ criteria })
    .where(and(eq(enquiries.id, enquiryId), agencyEq(enquiries.agencyId)));
}

/** Website enquiry about one home: same size, similar rent, same area. Null without a home to go on. */
export async function criteriaForEnquiry(propertyId: string | null, alerts: boolean): Promise<ApplicantCriteria | null> {
  if (!propertyId) return null;
  await ensureAgency();
  const [p] = await db
    .select()
    .from(properties)
    .where(and(eq(properties.id, propertyId), agencyEq(properties.agencyId)))
    .limit(1);
  return p ? criteriaFromProperty(p, alerts) : null;
}
