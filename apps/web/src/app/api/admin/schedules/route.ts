import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/api-auth";
import { parseJsonBody } from "@/lib/api-validation";
import { getDefaultBranch } from "@/lib/db/queries";
import { actorOf, logActivity } from "@/lib/db/queries/activity";
import { addRoutineInspectionsForLetProperties } from "@/lib/maintenance/schedules";

const schema = z.object({
  action: z.literal("routine_inspections_for_all"),
  every_months: z.number().int().min(1).max(24),
  assignee_staff_id: z.string().nullable().optional(),
});

/** Add routine inspections to every let property that doesn't have them. */
export async function POST(request: Request) {
  const { session, error } = await requireAdminApi();
  if (error) return error;
  const branch = await getDefaultBranch();
  if (!branch) return NextResponse.json({ error: "No branch configured" }, { status: 400 });
  const parsed = await parseJsonBody(request, schema);
  if (parsed.error) return parsed.error;
  const added = await addRoutineInspectionsForLetProperties(
    branch.id,
    parsed.data.every_months,
    parsed.data.assignee_staff_id ?? null
  );
  await logActivity(actorOf(session), {
    branchId: branch.id,
    entityType: "branch",
    action: "schedule_bulk_added",
    summary: `Routine inspections every ${parsed.data.every_months} months added to ${added} let properties`,
  });
  return NextResponse.json({ added });
}
