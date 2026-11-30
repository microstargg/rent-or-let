import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/api-auth";
import { parseJsonBody } from "@/lib/api-validation";
import { getPropertyById } from "@/lib/db/queries";
import { actorOf, logActivity } from "@/lib/db/queries/activity";
import { addPresetSchedule, createSchedule, SCHEDULE_PRESETS } from "@/lib/maintenance/schedules";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const presetKeys = SCHEDULE_PRESETS.map((p) => p.key) as [string, ...string[]];

const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("preset"),
    preset: z.enum(presetKeys),
    contractor_id: z.string().uuid().nullable().optional(),
    assignee_staff_id: z.string().nullable().optional(),
    first_due: isoDate.nullable().optional(),
  }),
  z.object({
    action: z.literal("custom"),
    kind: z.enum(["job", "inspection"]),
    title: z.string().trim().min(1).max(200),
    category: z.string().nullable().optional(),
    every_months: z.number().int().min(1).max(120),
    first_due: isoDate,
    lead_days: z.number().int().min(0).max(120).optional(),
    contractor_id: z.string().uuid().nullable().optional(),
    assignee_staff_id: z.string().nullable().optional(),
    notes: z.string().max(1000).nullable().optional(),
  }),
]);

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAdminApi();
  if (error) return error;
  const { id } = await params;
  const property = await getPropertyById(id);
  if (!property) return NextResponse.json({ error: "Property not found" }, { status: 404 });
  const parsed = await parseJsonBody(request, schema);
  if (parsed.error) return parsed.error;
  const body = parsed.data;

  const row =
    body.action === "preset"
      ? await addPresetSchedule(property.branch_id, id, body.preset as (typeof SCHEDULE_PRESETS)[number]["key"], {
          contractorId: body.contractor_id ?? null,
          assigneeStaffId: body.assignee_staff_id ?? null,
          firstDue: body.first_due ?? null,
        })
      : await createSchedule(property.branch_id, id, {
          kind: body.kind,
          title: body.title,
          category: body.category ?? null,
          everyMonths: body.every_months,
          nextDue: body.first_due,
          leadDays: body.lead_days,
          contractorId: body.contractor_id ?? null,
          assigneeStaffId: body.assignee_staff_id ?? null,
          notes: body.notes ?? null,
        });
  if (!row) return NextResponse.json({ error: "This property already has that schedule." }, { status: 409 });
  await logActivity(actorOf(session), {
    branchId: property.branch_id,
    entityType: "property",
    entityId: id,
    propertyId: id,
    action: "schedule_added",
    summary: `Planned maintenance added: ${row.title}`,
  });
  return NextResponse.json(row, { status: 201 });
}
