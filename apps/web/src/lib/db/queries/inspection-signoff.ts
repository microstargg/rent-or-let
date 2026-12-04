import { createHash, randomUUID } from "crypto";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { agencyEq, ensureAgency } from "@/lib/db/agency-scope";
import { inspections, properties, tenancies } from "@/lib/db/schema";
import { renterOnTenancy } from "@/lib/db/renter-tenancy";
import { parseInspectionReport } from "@/lib/inspections/report";
import { parseSignoff, type InspectionSignoff } from "@/lib/inspections/signoff";

/** Stable hash of the report content (rooms, items, meters, keys, alarms). */
export function hashReport(meta: unknown): string {
  const report = parseInspectionReport(meta);
  return createHash("sha256").update(JSON.stringify(report)).digest("hex");
}

/**
 * Change the sign-off record on an inspection. Reads the latest meta first so a
 * report autosave in between isn't lost (the report and sign-off are separate keys).
 */
export async function updateInspectionSignoff(
  inspectionId: string,
  fn: (current: InspectionSignoff, meta: Record<string, unknown>) => InspectionSignoff
): Promise<InspectionSignoff | null> {
  await ensureAgency();
  const [row] = await db
    .select({ meta: inspections.meta })
    .from(inspections)
    .where(and(eq(inspections.id, inspectionId), agencyEq(inspections.agencyId)))
    .limit(1);
  if (!row) return null;
  const meta = (row.meta && typeof row.meta === "object" ? row.meta : {}) as Record<string, unknown>;
  const next = fn(parseSignoff(meta), meta);
  await db
    .update(inspections)
    .set({ meta: { ...meta, signoff: next } })
    .where(and(eq(inspections.id, inspectionId), agencyEq(inspections.agencyId)));
  return next;
}

export function newId() {
  return randomUUID();
}

/**
 * An inspection a renter may see: on a tenancy they're a tenant on, completed,
 * and sent to the tenants for review (or signed by them on the day).
 */
export async function getInspectionForRenter(inspectionId: string, renterId: string) {
  await ensureAgency();
  const [row] = await db
    .select({ inspection: inspections, propertyAddress: properties.displayAddress, tenancy: tenancies })
    .from(inspections)
    .innerJoin(tenancies, eq(inspections.tenancyId, tenancies.id))
    .innerJoin(properties, eq(inspections.propertyId, properties.id))
    .where(
      and(
        eq(inspections.id, inspectionId),
        isNotNull(inspections.completedAt),
        renterOnTenancy(renterId),
        agencyEq(inspections.agencyId)
      )
    )
    .limit(1);
  if (!row) return null;
  const signoff = parseSignoff(row.inspection.meta);
  const shared = Boolean(signoff.review) || signoff.signatures.some((s) => s.role === "tenant");
  return shared ? { ...row, signoff } : null;
}

/** Reports shared with this renter, newest first. */
export async function listInspectionsForRenter(renterId: string) {
  await ensureAgency();
  const rows = await db
    .select({ inspection: inspections, propertyAddress: properties.displayAddress })
    .from(inspections)
    .innerJoin(tenancies, eq(inspections.tenancyId, tenancies.id))
    .innerJoin(properties, eq(inspections.propertyId, properties.id))
    .where(and(isNotNull(inspections.completedAt), renterOnTenancy(renterId), agencyEq(inspections.agencyId)))
    .orderBy(desc(inspections.completedAt));
  return rows
    .map((r) => ({ ...r, signoff: parseSignoff(r.inspection.meta) }))
    .filter((r) => Boolean(r.signoff.review) || r.signoff.signatures.some((s) => s.role === "tenant"));
}
