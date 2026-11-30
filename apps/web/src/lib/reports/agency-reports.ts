import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { agencyEq, ensureAgency } from "@/lib/db/agency-scope";
import { activityLog, landlordLedgerEntries, landlords, properties, tenancies, tickets } from "@/lib/db/schema";
import { listArrears } from "@/lib/db/queries/finance";

/**
 * Figures for the agency owner: occupancy and voids, arrears by age, fee
 * income by month, repair times and the top landlords by fees.
 */

const DAY = 86_400_000;

function londonToday(now: Date): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
}

function daysBetween(a: string, b: string): number {
  return Math.round((new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / DAY);
}

export interface TenancySpan {
  propertyId: string;
  startDate: string;
  endDate: string | null;
  status: string;
}

/** Gaps between one tenancy ending and the next starting, for voids that ended in the window. */
export function voidGaps(spans: TenancySpan[], fromIso: string): { propertyId: string; days: number }[] {
  const byProperty = new Map<string, TenancySpan[]>();
  for (const s of spans) {
    const list = byProperty.get(s.propertyId) ?? [];
    list.push(s);
    byProperty.set(s.propertyId, list);
  }
  const gaps: { propertyId: string; days: number }[] = [];
  for (const [propertyId, list] of byProperty) {
    const sorted = [...list].sort((a, b) => a.startDate.localeCompare(b.startDate));
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1]!;
      const next = sorted[i]!;
      if (!prev.endDate || next.startDate < fromIso) continue;
      const days = daysBetween(prev.endDate, next.startDate) - 1;
      gaps.push({ propertyId, days: Math.max(0, days) });
    }
  }
  return gaps;
}

export interface ArrearsBand {
  label: string;
  count: number;
  amount: number;
}

export function ageArrears(rows: { balance: number; oldestDue: string | null }[], todayIso: string): ArrearsBand[] {
  const bands: ArrearsBand[] = [
    { label: "Up to 30 days", count: 0, amount: 0 },
    { label: "31 to 60 days", count: 0, amount: 0 },
    { label: "61 to 90 days", count: 0, amount: 0 },
    { label: "Over 90 days", count: 0, amount: 0 },
  ];
  for (const r of rows) {
    if (r.balance <= 0.004) continue;
    const age = r.oldestDue ? daysBetween(r.oldestDue, todayIso) : 0;
    const band = age <= 30 ? 0 : age <= 60 ? 1 : age <= 90 ? 2 : 3;
    bands[band]!.count++;
    bands[band]!.amount += r.balance;
  }
  return bands.map((b) => ({ ...b, amount: Math.round(b.amount * 100) / 100 }));
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export async function loadAgencyReports(branchId: string, now = new Date()) {
  await ensureAgency();
  const today = londonToday(now);
  const from = new Date(now.getTime() - 365 * DAY);
  const fromIso = from.toISOString().slice(0, 10);
  const firstMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));

  const [props, spans, arrears, fees, repairRows, selfFixed] = await Promise.all([
    db
      .select({ id: properties.id, status: properties.status, address: properties.displayAddress })
      .from(properties)
      .where(and(agencyEq(properties.agencyId), eq(properties.branchId, branchId))),
    db
      .select({ propertyId: tenancies.propertyId, startDate: tenancies.startDate, endDate: tenancies.endDate, status: tenancies.status })
      .from(tenancies)
      .where(and(agencyEq(tenancies.agencyId), eq(tenancies.branchId, branchId))),
    listArrears(branchId),
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${landlordLedgerEntries.occurredAt} at time zone 'Europe/London'), 'YYYY-MM')`,
        landlordId: landlordLedgerEntries.landlordId,
        entryType: landlordLedgerEntries.entryType,
        total: sql<string>`sum(-${landlordLedgerEntries.amount})`,
      })
      .from(landlordLedgerEntries)
      .where(
        and(
          agencyEq(landlordLedgerEntries.agencyId),
          eq(landlordLedgerEntries.branchId, branchId),
          inArray(landlordLedgerEntries.entryType, ["management_fee", "letting_fee"]),
          gte(landlordLedgerEntries.occurredAt, firstMonth)
        )
      )
      .groupBy(sql`1`, landlordLedgerEntries.landlordId, landlordLedgerEntries.entryType),
    db
      .select({ status: tickets.status, createdAt: tickets.createdAt, updatedAt: tickets.updatedAt, isEmergency: tickets.isEmergency, source: tickets.source })
      .from(tickets)
      .where(and(agencyEq(tickets.agencyId), eq(tickets.branchId, branchId), gte(tickets.createdAt, from))),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(activityLog)
      .where(and(agencyEq(activityLog.agencyId), eq(activityLog.action, "fault_self_fixed"), gte(activityLog.createdAt, from))),
  ]);

  // Occupancy: properties we manage (not drafts or archived) with a live tenancy today.
  const managed = props.filter((p) => p.status !== "archived" && p.status !== "draft");
  const letNow = new Set(
    spans.filter((s) => s.status === "active" && s.startDate <= today && (!s.endDate || s.endDate >= today)).map((s) => s.propertyId)
  );
  const managedLet = managed.filter((p) => letNow.has(p.id)).length;
  const lastEnd = new Map<string, string>();
  for (const s of spans) {
    if (s.endDate && s.endDate <= today && (!lastEnd.get(s.propertyId) || s.endDate > lastEnd.get(s.propertyId)!)) {
      lastEnd.set(s.propertyId, s.endDate);
    }
  }
  const emptyNow = managed
    .filter((p) => !letNow.has(p.id))
    .map((p) => ({ id: p.id, address: p.address, since: lastEnd.get(p.id) ?? null, days: lastEnd.get(p.id) ? daysBetween(lastEnd.get(p.id)!, today) : null }))
    .sort((a, b) => (b.days ?? -1) - (a.days ?? -1));
  const gaps = voidGaps(spans, fromIso);

  // Fee income per month (gross, including VAT where charged).
  const months: { key: string; label: string; management: number; letting: number }[] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(firstMonth.getUTCFullYear(), firstMonth.getUTCMonth() + i, 1));
    months.push({
      key: d.toISOString().slice(0, 7),
      label: d.toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }),
      management: 0,
      letting: 0,
    });
  }
  const byLandlord = new Map<string, number>();
  for (const f of fees) {
    const amount = Number(f.total) || 0;
    const m = months.find((x) => x.key === f.month);
    if (m) {
      if (f.entryType === "letting_fee") m.letting += amount;
      else m.management += amount;
    }
    byLandlord.set(f.landlordId, (byLandlord.get(f.landlordId) ?? 0) + amount);
  }
  const topIds = [...byLandlord.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const names = topIds.length
    ? await db
        .select({ id: landlords.id, first: landlords.firstName, last: landlords.lastName })
        .from(landlords)
        .where(and(agencyEq(landlords.agencyId), inArray(landlords.id, topIds.map(([id]) => id))))
    : [];
  const topLandlords = topIds.map(([id, total]) => {
    const n = names.find((x) => x.id === id);
    return { id, name: n ? `${n.first} ${n.last}`.trim() : "Landlord", total: Math.round(total * 100) / 100 };
  });

  // Repairs: time to finish, open now, emergencies, and fixes avoided by the self-help tips.
  const reactive = repairRows.filter((t) => t.source !== "planned");
  const finished = reactive.filter((t) => t.status === "completed");
  const daysToFinish = finished.map((t) => (t.updatedAt.getTime() - t.createdAt.getTime()) / DAY);

  return {
    occupancy: {
      managed: managed.length,
      let: managedLet,
      rate: managed.length ? managedLet / managed.length : null,
      emptyNow,
      averageVoidDays: gaps.length ? Math.round(gaps.reduce((s, g) => s + g.days, 0) / gaps.length) : null,
      relets: gaps.length,
    },
    arrears: {
      bands: ageArrears(arrears.map((a) => ({ balance: a.balance, oldestDue: a.oldestDue })), today),
    },
    fees: {
      months: months.map((m) => ({ ...m, management: Math.round(m.management * 100) / 100, letting: Math.round(m.letting * 100) / 100 })),
      total: Math.round(months.reduce((s, m) => s + m.management + m.letting, 0) * 100) / 100,
      topLandlords,
    },
    repairs: {
      reported: reactive.length,
      finished: finished.length,
      open: reactive.filter((t) => t.status !== "completed" && t.status !== "cancelled").length,
      emergencies: reactive.filter((t) => t.isEmergency).length,
      medianDays: median(daysToFinish),
      planned: repairRows.length - reactive.length,
      selfFixed: selfFixed[0]?.n ?? 0,
    },
  };
}

export type AgencyReports = Awaited<ReturnType<typeof loadAgencyReports>>;
