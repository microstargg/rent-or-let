import { and, desc, eq, ilike, or, sql, type AnyColumn } from "drizzle-orm";
import { TICKET_STATUS_LABEL } from "@/lib/maintenance/job-stage";
import { db } from "@/lib/db";
import { agencyEq, ensureAgency } from "@/lib/db/agency-scope";
import { contractors, landlords, properties, renters, tenancies, tickets } from "@/lib/db/schema";

export interface SearchHit {
  kind: "property" | "tenant" | "landlord" | "tenancy" | "repair" | "contractor";
  id: string;
  title: string;
  detail: string | null;
  href: string;
}

const LIMIT = 6;

/** Escape % and _ so a search for "50%" means the text, not a wildcard. */
function like(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

function digits(s: string): string {
  return s.replace(/\D/g, "");
}

/**
 * One search box for staff: properties by address or postcode, tenants and
 * landlords by name, email or phone, tenancies by payment reference, repairs by
 * summary or R- reference, and contractors.
 */
export async function globalSearch(raw: string): Promise<SearchHit[]> {
  const q = raw.trim().slice(0, 80);
  if (q.length < 2) return [];
  await ensureAgency();
  const pattern = like(q);
  const phone = digits(q);
  const phonePattern = phone.length >= 5 ? `%${phone}%` : null;
  const nameParts = q.split(/\s+/).filter(Boolean);
  const fullName = (first: AnyColumn, last: AnyColumn) => sql`(${first} || ' ' || ${last})`;
  const repairRef = /^r-?([0-9a-f]{4})$/i.exec(q)?.[1]?.toLowerCase() ?? null;

  const [props, people, owners, lets, repairs, trades] = await Promise.all([
    db
      .select({ id: properties.id, address: properties.displayAddress, postcode: properties.postcode, status: properties.status })
      .from(properties)
      .where(
        and(
          agencyEq(properties.agencyId),
          or(
            ilike(properties.displayAddress, pattern),
            ilike(sql`replace(${properties.postcode}, ' ', '')`, like(q.replace(/\s+/g, "")))
          )
        )
      )
      .limit(LIMIT),
    db
      .select({ id: renters.id, first: renters.firstName, last: renters.lastName, email: renters.email, phone: renters.phone })
      .from(renters)
      .where(
        and(
          agencyEq(renters.agencyId),
          or(
            ilike(fullName(renters.firstName, renters.lastName), pattern),
            ilike(renters.email, pattern),
            nameParts.length > 1 ? undefined : ilike(renters.lastName, pattern),
            phonePattern ? sql`regexp_replace(coalesce(${renters.phone}, ''), '\\D', '', 'g') like ${phonePattern}` : undefined
          )
        )
      )
      .limit(LIMIT),
    db
      .select({ id: landlords.id, first: landlords.firstName, last: landlords.lastName, email: landlords.email, phone: landlords.phone })
      .from(landlords)
      .where(
        and(
          agencyEq(landlords.agencyId),
          or(
            ilike(fullName(landlords.firstName, landlords.lastName), pattern),
            ilike(landlords.email, pattern),
            phonePattern ? sql`regexp_replace(coalesce(${landlords.phone}, ''), '\\D', '', 'g') like ${phonePattern}` : undefined
          )
        )
      )
      .limit(LIMIT),
    db
      .select({ id: tenancies.id, ref: sql<string>`${tenancies.metadata}->>'payment_ref'`, address: properties.displayAddress, status: tenancies.status })
      .from(tenancies)
      .innerJoin(properties, eq(tenancies.propertyId, properties.id))
      .where(and(agencyEq(tenancies.agencyId), ilike(sql`${tenancies.metadata}->>'payment_ref'`, pattern)))
      .limit(LIMIT),
    db
      .select({ id: tickets.id, summary: tickets.summary, status: tickets.status, address: properties.displayAddress })
      .from(tickets)
      .innerJoin(properties, eq(tickets.propertyId, properties.id))
      .where(
        and(
          agencyEq(tickets.agencyId),
          repairRef
            ? sql`replace(${tickets.id}::text, '-', '') like ${`${repairRef}%`}`
            : ilike(tickets.summary, pattern)
        )
      )
      .orderBy(desc(tickets.createdAt))
      .limit(LIMIT),
    db
      .select({ id: contractors.id, name: contractors.name, trade: contractors.trade })
      .from(contractors)
      .where(and(agencyEq(contractors.agencyId), or(ilike(contractors.name, pattern), ilike(contractors.trade, pattern))))
      .limit(4),
  ]);

  const hits: SearchHit[] = [];
  for (const p of props) {
    hits.push({ kind: "property", id: p.id, title: p.address, detail: `${p.postcode} · ${p.status.replaceAll("_", " ")}`, href: `/properties/${p.id}` });
  }
  for (const r of people) {
    hits.push({ kind: "tenant", id: r.id, title: `${r.first} ${r.last}`.trim(), detail: [r.email, r.phone].filter(Boolean).join(" · ") || null, href: `/renters/${r.id}` });
  }
  for (const l of owners) {
    hits.push({ kind: "landlord", id: l.id, title: `${l.first} ${l.last}`.trim(), detail: [l.email, l.phone].filter(Boolean).join(" · ") || null, href: `/landlords/${l.id}` });
  }
  for (const t of lets) {
    hits.push({ kind: "tenancy", id: t.id, title: `Payment ref ${t.ref}`, detail: `${t.address} · ${t.status}`, href: `/tenancies/${t.id}` });
  }
  for (const t of repairs) {
    hits.push({ kind: "repair", id: t.id, title: t.summary, detail: `${t.address} · ${TICKET_STATUS_LABEL[t.status] ?? t.status}`, href: `/tickets/${t.id}` });
  }
  for (const c of trades) {
    hits.push({ kind: "contractor", id: c.id, title: c.name, detail: c.trade, href: `/contractors` });
  }
  return hits;
}
