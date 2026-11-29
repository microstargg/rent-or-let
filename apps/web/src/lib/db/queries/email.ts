import { randomBytes } from "crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { getAgency } from "@repo/config/server";
import { db } from "../index";
import { agencyEq, currentAgencyId, ensureAgency } from "../agency-scope";
import {
  contractors,
  emailMessages,
  emailReplyTokens,
  landlords,
  properties,
  renters,
  tenancies,
} from "../schema";

export type EmailParty = "tenant" | "landlord" | "contractor" | "unknown";

/** Where replies go. Needs RESEND_INBOUND_DOMAIN (a domain set up for receiving in Resend). */
export function inboundDomain(): string | null {
  return process.env.RESEND_INBOUND_DOMAIN?.trim().toLowerCase() || null;
}

export function replyAddressFor(token: string): string | null {
  const domain = inboundDomain();
  if (!domain) return null;
  return `reply+${getAgency().slug}.${token}@${domain}`;
}

/** reply+pms.k3j9x2@in.example.com -> { agency: "pms", token: "k3j9x2" } */
export function parseReplyAddress(address: string): { agency: string; token: string } | null {
  const m = address.trim().toLowerCase().match(/^(?:.*<)?reply\+([a-z0-9-]+)\.([a-z0-9]{8,40})@/);
  return m ? { agency: m[1], token: m[2] } : null;
}

function newToken(): string {
  // 16 base32-ish characters: hard to guess, still short in an address.
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(randomBytes(16), (b) => alphabet[b % alphabet.length]).join("");
}

export async function getOrCreateReplyToken(data: {
  branchId: string;
  ticketId: string;
  workOrderId?: string | null;
  partyType: Exclude<EmailParty, "unknown">;
  partyId?: string | null;
  email: string;
}): Promise<string> {
  await ensureAgency();
  const email = data.email.trim().toLowerCase();
  const [existing] = await db
    .select({ token: emailReplyTokens.token })
    .from(emailReplyTokens)
    .where(
      and(
        agencyEq(emailReplyTokens.agencyId),
        eq(emailReplyTokens.ticketId, data.ticketId),
        eq(emailReplyTokens.partyType, data.partyType),
        eq(emailReplyTokens.email, email),
        data.workOrderId
          ? eq(emailReplyTokens.workOrderId, data.workOrderId)
          : // Tenant tokens are per repair, not per job.
            eq(emailReplyTokens.partyType, "tenant")
      )
    )
    .limit(1);
  if (existing) return existing.token;
  const token = newToken();
  await db.insert(emailReplyTokens).values({
    token,
    agencyId: currentAgencyId(),
    branchId: data.branchId,
    ticketId: data.ticketId,
    workOrderId: data.workOrderId ?? null,
    partyType: data.partyType,
    partyId: data.partyId ?? null,
    email,
  });
  return token;
}

export async function findReplyToken(token: string) {
  await ensureAgency();
  const [row] = await db
    .select()
    .from(emailReplyTokens)
    .where(and(eq(emailReplyTokens.token, token), agencyEq(emailReplyTokens.agencyId)))
    .limit(1);
  return row ?? null;
}

export interface EmailLogInput {
  branchId?: string | null;
  direction: "in" | "out";
  status: "sent" | "failed" | "received";
  partyType?: EmailParty | null;
  partyId?: string | null;
  fromEmail?: string | null;
  toEmail: string;
  subject: string;
  bodyText?: string | null;
  propertyId?: string | null;
  ticketId?: string | null;
  workOrderId?: string | null;
  providerId?: string | null;
  error?: string | null;
  meta?: Record<string, unknown>;
}

/**
 * Store one email in the history. Returns null when this provider id is already
 * stored (a webhook retry), so callers can stop before acting twice.
 */
export async function logEmail(row: EmailLogInput): Promise<string | null> {
  await ensureAgency();
  const [inserted] = await db
    .insert(emailMessages)
    .values({
      agencyId: currentAgencyId(),
      branchId: row.branchId ?? null,
      direction: row.direction,
      status: row.status,
      partyType: row.partyType ?? null,
      partyId: row.partyId ?? null,
      fromEmail: row.fromEmail ?? null,
      toEmail: row.toEmail,
      subject: row.subject.slice(0, 500),
      bodyText: row.bodyText ? row.bodyText.slice(0, 20_000) : null,
      propertyId: row.propertyId ?? null,
      ticketId: row.ticketId ?? null,
      workOrderId: row.workOrderId ?? null,
      providerId: row.providerId ?? null,
      error: row.error ?? null,
      meta: row.meta ?? {},
    })
    .onConflictDoNothing()
    .returning({ id: emailMessages.id });
  return inserted?.id ?? null;
}

export async function updateEmailMeta(id: string, meta: Record<string, unknown>) {
  await ensureAgency();
  await db
    .update(emailMessages)
    .set({ meta })
    .where(and(eq(emailMessages.id, id), agencyEq(emailMessages.agencyId)));
}

export async function listEmailsForProperty(propertyId: string, limit = 100) {
  await ensureAgency();
  return db
    .select()
    .from(emailMessages)
    .where(and(eq(emailMessages.propertyId, propertyId), agencyEq(emailMessages.agencyId)))
    .orderBy(desc(emailMessages.createdAt))
    .limit(limit);
}

export async function listEmailsForTicket(ticketId: string, limit = 100) {
  await ensureAgency();
  return db
    .select()
    .from(emailMessages)
    .where(and(eq(emailMessages.ticketId, ticketId), agencyEq(emailMessages.agencyId)))
    .orderBy(desc(emailMessages.createdAt))
    .limit(limit);
}

export interface MatchedSender {
  partyType: Exclude<EmailParty, "unknown">;
  partyId: string;
  name: string;
  branchId: string;
  /** Their property: the current tenancy for a tenant, the only property for a landlord. */
  propertyId: string | null;
}

/** Who sent an email to the shared inbox, if they are a tenant, landlord or contractor we know. */
export async function matchSender(email: string): Promise<MatchedSender | null> {
  await ensureAgency();
  const address = email.trim().toLowerCase();
  if (!address) return null;

  const [renter] = await db
    .select({ id: renters.id, firstName: renters.firstName, lastName: renters.lastName, branchId: renters.branchId })
    .from(renters)
    .where(and(sql`lower(${renters.email}) = ${address}`, agencyEq(renters.agencyId)))
    .limit(1);
  if (renter) {
    const [tenancy] = await db
      .select({ propertyId: tenancies.propertyId })
      .from(tenancies)
      .where(and(eq(tenancies.primaryRenterId, renter.id), agencyEq(tenancies.agencyId)))
      .orderBy(desc(tenancies.startDate))
      .limit(1);
    return {
      partyType: "tenant",
      partyId: renter.id,
      name: `${renter.firstName} ${renter.lastName}`.trim(),
      branchId: renter.branchId,
      propertyId: tenancy?.propertyId ?? null,
    };
  }

  const [landlord] = await db
    .select({ id: landlords.id, firstName: landlords.firstName, lastName: landlords.lastName, branchId: landlords.branchId })
    .from(landlords)
    .where(and(sql`lower(${landlords.email}) = ${address}`, agencyEq(landlords.agencyId)))
    .limit(1);
  if (landlord) {
    const owned = await db
      .select({ id: properties.id })
      .from(properties)
      .where(and(eq(properties.landlordId, landlord.id), agencyEq(properties.agencyId)))
      .limit(2);
    return {
      partyType: "landlord",
      partyId: landlord.id,
      name: `${landlord.firstName} ${landlord.lastName}`.trim(),
      branchId: landlord.branchId,
      propertyId: owned.length === 1 ? owned[0].id : null,
    };
  }

  const [contractor] = await db
    .select({ id: contractors.id, name: contractors.name, branchId: contractors.branchId })
    .from(contractors)
    .where(and(sql`lower(${contractors.email}) = ${address}`, agencyEq(contractors.agencyId)))
    .limit(1);
  if (contractor) {
    return {
      partyType: "contractor",
      partyId: contractor.id,
      name: contractor.name,
      branchId: contractor.branchId,
      propertyId: null,
    };
  }
  return null;
}

/** Emails to or from one person (landlord / tenant / contractor page). */
export async function listEmailsForParty(partyType: EmailParty, partyId: string, limit = 100) {
  await ensureAgency();
  return db
    .select()
    .from(emailMessages)
    .where(
      and(
        agencyEq(emailMessages.agencyId),
        eq(emailMessages.partyType, partyType),
        eq(emailMessages.partyId, partyId)
      )
    )
    .orderBy(desc(emailMessages.createdAt))
    .limit(limit);
}
