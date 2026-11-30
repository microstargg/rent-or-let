import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/api-auth";
import { parseJsonBody } from "@/lib/api-validation";
import { deleteSchedule, updateSchedule } from "@/lib/maintenance/schedules";

const schema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  every_months: z.number().int().min(1).max(120).optional(),
  next_due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  lead_days: z.number().int().min(0).max(120).optional(),
  contractor_id: z.string().uuid().nullable().optional(),
  assignee_staff_id: z.string().nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  active: z.boolean().optional(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAdminApi();
  if (error) return error;
  const { id } = await params;
  const parsed = await parseJsonBody(request, schema);
  if (parsed.error) return parsed.error;
  const b = parsed.data;
  const row = await updateSchedule(id, {
    ...(b.title !== undefined && { title: b.title }),
    ...(b.every_months !== undefined && { everyMonths: b.every_months }),
    ...(b.next_due !== undefined && { nextDue: b.next_due }),
    ...(b.lead_days !== undefined && { leadDays: b.lead_days }),
    ...(b.contractor_id !== undefined && { contractorId: b.contractor_id }),
    ...(b.assignee_staff_id !== undefined && { assigneeStaffId: b.assignee_staff_id }),
    ...(b.notes !== undefined && { notes: b.notes }),
    ...(b.active !== undefined && { active: b.active }),
  });
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(row);
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAdminApi();
  if (error) return error;
  const { id } = await params;
  await deleteSchedule(id);
  return NextResponse.json({ success: true });
}
