import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { agencyEq, currentAgencyId, ensureAgency } from "@/lib/db/agency-scope";
import {
  complianceItems,
  contractors,
  maintenanceSchedules,
  properties,
  tenancies,
} from "@/lib/db/schema";
import { createTicket, createWorkOrder } from "@/lib/db/queries/tickets";
import { createInspection } from "@/lib/db/queries/lifecycle";
import { notify } from "@/lib/db/queries/notifications";
import { logActivity } from "@/lib/db/queries/activity";
import { propertyComplianceMeta } from "@/lib/compliance/requirements";
import { addDaysToIso, addMonthsToIso, cycleDue, isCycleReady, todayIso } from "./schedule-cycle";

export { addDaysToIso, addMonthsToIso, cycleDue, isCycleReady };

/**
 * Planned maintenance: repeating jobs and routine inspections per property.
 * The daily job (cron/compliance) creates the repair or inspection `leadDays`
 * before it's due, then moves the schedule on to the next cycle.
 */

export type ScheduleRow = typeof maintenanceSchedules.$inferSelect;

export const SCHEDULE_KINDS = ["job", "inspection"] as const;

/** Ready-made schedules offered on a property. */
export const SCHEDULE_PRESETS = [
  {
    key: "gas_safety",
    title: "Gas safety check",
    kind: "job",
    category: "heating",
    everyMonths: 12,
    complianceType: "gas_safety",
    leadDays: 42,
    needsGas: true,
    hint: "Booked 6 weeks before the certificate runs out, so the renewal date is kept.",
  },
  {
    key: "boiler_service",
    title: "Boiler service",
    kind: "job",
    category: "heating",
    everyMonths: 12,
    complianceType: null,
    leadDays: 21,
    needsGas: true,
    hint: "Yearly service. Many agents book it with the gas safety check.",
  },
  {
    key: "eicr",
    title: "Electrical safety check (EICR)",
    kind: "job",
    category: "electrical",
    everyMonths: 60,
    complianceType: "eicr",
    leadDays: 42,
    needsGas: false,
    hint: "Booked 6 weeks before the current EICR runs out.",
  },
  {
    key: "routine_inspection",
    title: "Routine inspection",
    kind: "inspection",
    category: null,
    everyMonths: 6,
    complianceType: null,
    leadDays: 14,
    needsGas: false,
    hint: "A mid-tenancy visit. The tenant still needs 24 hours' written notice.",
  },
  {
    key: "gutters",
    title: "Gutter clearing",
    kind: "job",
    category: "structural",
    everyMonths: 12,
    complianceType: null,
    leadDays: 21,
    needsGas: false,
    hint: "Yearly, usually in autumn.",
  },
] as const;

export type SchedulePresetKey = (typeof SCHEDULE_PRESETS)[number]["key"];

async function latestExpiries(propertyIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!propertyIds.length) return map;
  const rows = await db
    .select({ propertyId: complianceItems.propertyId, type: complianceItems.type, expiresAt: complianceItems.expiresAt })
    .from(complianceItems)
    .where(and(agencyEq(complianceItems.agencyId), inArray(complianceItems.propertyId, propertyIds)));
  for (const r of rows) {
    if (!r.expiresAt) continue;
    const key = `${r.propertyId}:${r.type}`;
    const prev = map.get(key);
    if (!prev || r.expiresAt > prev) map.set(key, r.expiresAt);
  }
  return map;
}

export async function listSchedulesForProperty(propertyId: string) {
  await ensureAgency();
  const rows = await db
    .select({ schedule: maintenanceSchedules, contractorName: contractors.name })
    .from(maintenanceSchedules)
    .leftJoin(contractors, eq(maintenanceSchedules.contractorId, contractors.id))
    .where(and(eq(maintenanceSchedules.propertyId, propertyId), agencyEq(maintenanceSchedules.agencyId)))
    .orderBy(asc(maintenanceSchedules.title));
  const expiries = await latestExpiries([propertyId]);
  return rows.map((r) => ({
    ...r,
    due: cycleDue(r.schedule, r.schedule.complianceType ? expiries.get(`${propertyId}:${r.schedule.complianceType}`) ?? null : null),
  }));
}

/** Everything coming up across the agency in the next `days`, soonest first. */
export async function listUpcomingSchedules(branchId: string, days = 60, now = new Date()) {
  await ensureAgency();
  const rows = await db
    .select({
      schedule: maintenanceSchedules,
      propertyAddress: properties.displayAddress,
      contractorName: contractors.name,
    })
    .from(maintenanceSchedules)
    .innerJoin(properties, eq(maintenanceSchedules.propertyId, properties.id))
    .leftJoin(contractors, eq(maintenanceSchedules.contractorId, contractors.id))
    .where(
      and(
        agencyEq(maintenanceSchedules.agencyId),
        eq(maintenanceSchedules.branchId, branchId),
        eq(maintenanceSchedules.active, true)
      )
    );
  const expiries = await latestExpiries([...new Set(rows.map((r) => r.schedule.propertyId))]);
  const horizon = addDaysToIso(todayIso(now), days);
  return rows
    .map((r) => {
      const latest = r.schedule.complianceType
        ? expiries.get(`${r.schedule.propertyId}:${r.schedule.complianceType}`) ?? null
        : null;
      const due = cycleDue(r.schedule, latest, now);
      const booked = Boolean(due && r.schedule.lastCycleDue && r.schedule.lastCycleDue >= due);
      return { ...r, due, booked };
    })
    .filter((r) => r.due && r.due <= horizon)
    .sort((a, b) => (a.due ?? "").localeCompare(b.due ?? ""));
}

export interface ScheduleInput {
  kind: "job" | "inspection";
  title: string;
  category?: string | null;
  everyMonths: number;
  complianceType?: string | null;
  nextDue?: string | null;
  leadDays?: number;
  contractorId?: string | null;
  assigneeStaffId?: string | null;
  notes?: string | null;
  active?: boolean;
}

export async function createSchedule(branchId: string, propertyId: string, input: ScheduleInput) {
  await ensureAgency();
  const [row] = await db
    .insert(maintenanceSchedules)
    .values({
      agencyId: currentAgencyId(),
      branchId,
      propertyId,
      kind: input.kind,
      title: input.title.slice(0, 200),
      category: input.category ?? null,
      everyMonths: Math.max(1, Math.min(120, Math.round(input.everyMonths))),
      complianceType: input.complianceType ?? null,
      nextDue: input.complianceType ? null : input.nextDue ?? todayIso(),
      leadDays: Math.max(0, Math.min(120, Math.round(input.leadDays ?? 14))),
      contractorId: input.contractorId ?? null,
      assigneeStaffId: input.assigneeStaffId ?? null,
      notes: input.notes ?? null,
      active: input.active ?? true,
    })
    .returning();
  return row;
}

export async function updateSchedule(id: string, input: Partial<ScheduleInput>) {
  await ensureAgency();
  const [row] = await db
    .update(maintenanceSchedules)
    .set({
      ...(input.title !== undefined && { title: input.title.slice(0, 200) }),
      ...(input.category !== undefined && { category: input.category }),
      ...(input.everyMonths !== undefined && { everyMonths: Math.max(1, Math.min(120, Math.round(input.everyMonths))) }),
      ...(input.nextDue !== undefined && { nextDue: input.nextDue }),
      ...(input.leadDays !== undefined && { leadDays: Math.max(0, Math.min(120, Math.round(input.leadDays))) }),
      ...(input.contractorId !== undefined && { contractorId: input.contractorId }),
      ...(input.assigneeStaffId !== undefined && { assigneeStaffId: input.assigneeStaffId }),
      ...(input.notes !== undefined && { notes: input.notes }),
      ...(input.active !== undefined && { active: input.active }),
    })
    .where(and(eq(maintenanceSchedules.id, id), agencyEq(maintenanceSchedules.agencyId)))
    .returning();
  return row ?? null;
}

export async function deleteSchedule(id: string) {
  await ensureAgency();
  await db
    .delete(maintenanceSchedules)
    .where(and(eq(maintenanceSchedules.id, id), agencyEq(maintenanceSchedules.agencyId)));
}

/** Add a ready-made schedule to a property, skipping one it already has. */
export async function addPresetSchedule(
  branchId: string,
  propertyId: string,
  key: SchedulePresetKey,
  opts: { contractorId?: string | null; assigneeStaffId?: string | null; firstDue?: string | null } = {}
) {
  const preset = SCHEDULE_PRESETS.find((p) => p.key === key);
  if (!preset) return null;
  await ensureAgency();
  const [existing] = await db
    .select({ id: maintenanceSchedules.id })
    .from(maintenanceSchedules)
    .where(
      and(
        eq(maintenanceSchedules.propertyId, propertyId),
        eq(maintenanceSchedules.title, preset.title),
        agencyEq(maintenanceSchedules.agencyId)
      )
    )
    .limit(1);
  if (existing) return null;
  return createSchedule(branchId, propertyId, {
    kind: preset.kind,
    title: preset.title,
    category: preset.category,
    everyMonths: preset.everyMonths,
    complianceType: preset.complianceType,
    leadDays: preset.leadDays,
    nextDue: opts.firstDue ?? null,
    contractorId: opts.contractorId ?? null,
    assigneeStaffId: opts.assigneeStaffId ?? null,
  });
}

/**
 * Routine inspections for every let property that doesn't have one yet, the
 * first one `everyMonths` after the tenancy started (or soon, if that's passed).
 */
export async function addRoutineInspectionsForLetProperties(
  branchId: string,
  everyMonths: number,
  assigneeStaffId?: string | null,
  now = new Date()
): Promise<number> {
  await ensureAgency();
  const lets = await db
    .select({ propertyId: tenancies.propertyId, startDate: tenancies.startDate })
    .from(tenancies)
    .where(and(agencyEq(tenancies.agencyId), eq(tenancies.branchId, branchId), eq(tenancies.status, "active")))
    .orderBy(desc(tenancies.startDate));
  const seen = new Set<string>();
  let added = 0;
  const today = todayIso(now);
  for (const t of lets) {
    if (seen.has(t.propertyId)) continue;
    seen.add(t.propertyId);
    let first = addMonthsToIso(t.startDate, everyMonths);
    while (first < today) first = addMonthsToIso(first, everyMonths);
    const row = await addPresetSchedule(branchId, t.propertyId, "routine_inspection", {
      assigneeStaffId,
      firstDue: first,
    });
    if (row && everyMonths !== 6) await updateSchedule(row.id, { everyMonths });
    if (row) added++;
  }
  return added;
}

/** Create today's planned jobs and inspections. Run once a day. */
export async function runDueSchedules(branchId: string, now = new Date()) {
  await ensureAgency();
  const rows = await db
    .select({ schedule: maintenanceSchedules, property: properties })
    .from(maintenanceSchedules)
    .innerJoin(properties, eq(maintenanceSchedules.propertyId, properties.id))
    .where(
      and(
        agencyEq(maintenanceSchedules.agencyId),
        eq(maintenanceSchedules.branchId, branchId),
        eq(maintenanceSchedules.active, true)
      )
    );
  if (!rows.length) return { created: 0, skipped: 0 };
  const expiries = await latestExpiries([...new Set(rows.map((r) => r.schedule.propertyId))]);
  let created = 0;
  let skipped = 0;
  for (const { schedule: s, property } of rows) {
    const latest = s.complianceType ? expiries.get(`${s.propertyId}:${s.complianceType}`) ?? null : null;
    const { ready, due } = isCycleReady(s, latest, now);
    if (!ready || !due) continue;
    // Gas jobs on a property marked as having no gas supply are skipped, not created.
    if (s.category === "heating" && propertyComplianceMeta(property.metadata).gasSupply === false) {
      skipped++;
      continue;
    }
    const [tenancy] = await db
      .select({ id: tenancies.id })
      .from(tenancies)
      .where(and(eq(tenancies.propertyId, s.propertyId), eq(tenancies.status, "active"), agencyEq(tenancies.agencyId)))
      .orderBy(desc(tenancies.startDate))
      .limit(1);

    let ticketId: string | null = null;
    let inspectionId: string | null = null;
    if (s.kind === "inspection") {
      const at = new Date(`${due}T10:00:00Z`);
      const insp = await createInspection({
        branchId,
        propertyId: s.propertyId,
        tenancyId: tenancy?.id ?? null,
        type: "interim",
        scheduledAt: at,
        notes: s.notes ?? `Planned: ${s.title}`,
        inspectorStaffId: s.assigneeStaffId,
      });
      inspectionId = insp?.id ?? null;
      if (s.assigneeStaffId && insp) {
        await notify([s.assigneeStaffId], {
          type: "task_assigned",
          title: `Inspection to book: ${property.displayAddress}`,
          body: `${s.title} due ${due}. Remember to give the tenant 24 hours' written notice.`,
          href: `/inspections/${insp.id}`,
          dedupeKey: `schedule:${s.id}:${due}`,
        });
      }
    } else {
      const ticket = await createTicket({
        branchId,
        propertyId: s.propertyId,
        tenancyId: tenancy?.id ?? null,
        reportedByType: "staff",
        source: "planned",
        summary: s.title,
        description: [`Planned maintenance, due ${due}.`, s.notes].filter(Boolean).join("\n\n"),
        category: s.category,
        priority: "low",
      });
      ticketId = ticket?.id ?? null;
      if (ticket && (s.contractorId || s.assigneeStaffId)) {
        await createWorkOrder({
          branchId,
          ticketId: ticket.id,
          contractorId: s.contractorId,
          assigneeStaffId: s.assigneeStaffId,
          status: s.contractorId ? "assigned" : "draft",
          // No contractor but a member of staff: they're doing it themselves.
          doer: s.contractorId ? "contractor" : "staff",
        });
      }
    }

    await db
      .update(maintenanceSchedules)
      .set({
        lastCycleDue: due,
        lastCreatedAt: now,
        ...(ticketId && { lastTicketId: ticketId }),
        ...(inspectionId && { lastInspectionId: inspectionId }),
        ...(!s.complianceType && { nextDue: addMonthsToIso(due, s.everyMonths) }),
      })
      .where(eq(maintenanceSchedules.id, s.id));
    await logActivity(null, {
      branchId,
      entityType: "property",
      entityId: s.propertyId,
      propertyId: s.propertyId,
      action: "planned_work_created",
      summary: `${s.kind === "inspection" ? "Inspection" : "Job"} created from schedule: ${s.title} (due ${due})`,
      meta: { scheduleId: s.id, ticketId, inspectionId },
    });
    created++;
  }
  return { created, skipped };
}
