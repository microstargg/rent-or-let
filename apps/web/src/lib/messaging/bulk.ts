import { and, eq, inArray } from "drizzle-orm";
import { getTenant } from "@repo/config/server";
import { db } from "@/lib/db";
import { agencyEq, ensureAgency } from "@/lib/db/agency-scope";
import { landlords, properties, renters, tenancies, tenancyParties } from "@/lib/db/schema";
import { listArrears } from "@/lib/db/queries/finance";
import { logEmail } from "@/lib/db/queries/email";
import { logActivity, type Actor } from "@/lib/db/queries/activity";
import { sendEmail } from "@/lib/email/send";
import { renderRepairEmail } from "@/lib/email/repair-email-template";
import { isSmsConfigured, sendSms, toUkMobile } from "@/lib/sms/send";

/**
 * One message to a group of tenants or landlords, e.g. an office closure or a
 * water shut-off at a block. Each email is sent separately (nobody sees the
 * other addresses) and kept on the person's Emails tab.
 */

export const AUDIENCES = [
  { value: "tenants_all", label: "All current tenants" },
  { value: "tenants_property", label: "Tenants at one property" },
  { value: "tenants_postcode", label: "Tenants in a street or postcode" },
  { value: "tenants_arrears", label: "Tenants with rent overdue" },
  { value: "landlords_all", label: "All landlords with a property" },
] as const;

export type Audience = (typeof AUDIENCES)[number]["value"];

export interface Recipient {
  partyType: "tenant" | "landlord";
  id: string;
  firstName: string;
  email: string | null;
  phone: string | null;
  propertyId: string | null;
  propertyAddress: string | null;
}

export const MERGE_FIELDS = ["{first_name}", "{property_address}", "{agency_name}"] as const;

export function fillTemplate(text: string, r: Pick<Recipient, "firstName" | "propertyAddress">, agencyName: string): string {
  return text
    .replaceAll("{first_name}", r.firstName || "there")
    .replaceAll("{property_address}", r.propertyAddress ?? "your home")
    .replaceAll("{agency_name}", agencyName);
}

export async function listRecipients(
  branchId: string,
  audience: Audience,
  opts: { propertyId?: string | null; postcode?: string | null } = {}
): Promise<Recipient[]> {
  await ensureAgency();
  if (audience === "landlords_all") {
    const rows = await db
      .selectDistinct({ id: landlords.id, firstName: landlords.firstName, email: landlords.email, phone: landlords.phone })
      .from(landlords)
      .innerJoin(properties, eq(properties.landlordId, landlords.id))
      .where(and(agencyEq(landlords.agencyId), eq(properties.branchId, branchId)));
    return rows.map((r) => ({ partyType: "landlord", ...r, propertyId: null, propertyAddress: null }));
  }

  const conds = [agencyEq(tenancies.agencyId), eq(tenancies.branchId, branchId), eq(tenancies.status, "active")];
  if (audience === "tenants_property") {
    if (!opts.propertyId) return [];
    conds.push(eq(tenancies.propertyId, opts.propertyId));
  }
  if (audience === "tenants_arrears") {
    const owing = (await listArrears(branchId)).map((a) => a.tenancyId);
    if (!owing.length) return [];
    conds.push(inArray(tenancies.id, owing));
  }
  const lets = await db
    .select({ tenancyId: tenancies.id, leadId: tenancies.primaryRenterId, propertyId: tenancies.propertyId, address: properties.displayAddress, postcode: properties.postcode })
    .from(tenancies)
    .innerJoin(properties, eq(tenancies.propertyId, properties.id))
    .where(and(...conds));
  const filtered =
    audience === "tenants_postcode" && opts.postcode?.trim()
      ? lets.filter((l) => {
          const needle = opts.postcode!.trim().toLowerCase().replace(/\s+/g, "");
          return l.postcode.toLowerCase().replace(/\s+/g, "").startsWith(needle) || l.address.toLowerCase().includes(opts.postcode!.trim().toLowerCase());
        })
      : audience === "tenants_postcode"
        ? []
        : lets;
  if (!filtered.length) return [];
  const joint = await db
    .select({ tenancyId: tenancyParties.tenancyId, renterId: tenancyParties.renterId })
    .from(tenancyParties)
    .where(
      and(
        agencyEq(tenancyParties.agencyId),
        eq(tenancyParties.role, "tenant"),
        inArray(
          tenancyParties.tenancyId,
          filtered.map((l) => l.tenancyId)
        )
      )
    );
  const ids = new Set<string>(filtered.map((l) => l.leadId));
  for (const j of joint) if (j.renterId) ids.add(j.renterId);
  const people = await db
    .select({ id: renters.id, firstName: renters.firstName, email: renters.email, phone: renters.phone })
    .from(renters)
    .where(and(agencyEq(renters.agencyId), inArray(renters.id, [...ids])));
  const homeOf = new Map<string, { propertyId: string; address: string }>();
  for (const l of filtered) homeOf.set(l.leadId, { propertyId: l.propertyId, address: l.address });
  for (const j of joint) {
    const l = filtered.find((x) => x.tenancyId === j.tenancyId);
    if (l && j.renterId) homeOf.set(j.renterId, { propertyId: l.propertyId, address: l.address });
  }
  return people.map((p) => ({
    partyType: "tenant" as const,
    ...p,
    propertyId: homeOf.get(p.id)?.propertyId ?? null,
    propertyAddress: homeOf.get(p.id)?.address ?? null,
  }));
}

export async function sendBulkMessage(input: {
  branchId: string;
  recipients: Recipient[];
  subject: string;
  body: string;
  sms: boolean;
  actor: Actor | null;
}) {
  const agencyName = getTenant().name;
  const replyTo = getTenant().site.contact.email || undefined;
  const smsOn = input.sms && isSmsConfigured();
  let emailed = 0;
  let texted = 0;
  const failed: string[] = [];
  const noContact: string[] = [];
  for (const r of input.recipients) {
    const subject = fillTemplate(input.subject, r, agencyName);
    const body = fillTemplate(input.body, r, agencyName);
    let reached = false;
    if (r.email) {
      const { html, text } = renderRepairEmail({
        agencyName,
        heading: subject,
        paragraphs: body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean),
      });
      const result = await sendEmail({ to: r.email, subject, html, text, replyTo });
      await logEmail({
        branchId: input.branchId,
        direction: "out",
        status: result.ok ? "sent" : "failed",
        partyType: r.partyType,
        partyId: r.id,
        toEmail: r.email,
        subject,
        bodyText: text,
        propertyId: r.propertyId,
        providerId: result.ok ? result.id ?? null : null,
        error: result.ok ? null : result.error,
        meta: { kind: "bulk_message" },
      }).catch(() => null);
      if (result.ok) {
        emailed++;
        reached = true;
      } else failed.push(`${r.email}: ${result.error}`);
    }
    if (smsOn) {
      const to = toUkMobile(r.phone);
      if (to) {
        const res = await sendSms(to, `${agencyName}: ${body}`.slice(0, 459));
        if (res.ok) {
          texted++;
          reached = true;
        } else failed.push(`${to}: ${res.error}`);
      }
    }
    if (!reached && !r.email) noContact.push(r.firstName);
  }
  await logActivity(input.actor, {
    branchId: input.branchId,
    entityType: "message",
    action: "bulk_message_sent",
    summary: `Message "${input.subject.slice(0, 80)}" sent to ${input.recipients.length} people (${emailed} emails${smsOn ? `, ${texted} texts` : ""})`,
    meta: { failed: failed.length, noContact: noContact.length },
  });
  return { emailed, texted, failed, noContact: noContact.length };
}
