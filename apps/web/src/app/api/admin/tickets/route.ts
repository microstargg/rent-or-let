import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/api-auth";
import {
  createTicket,
  updateTicketStatus,
  addTicketMessage,
  createWorkOrder,
  updateWorkOrder,
  getDefaultBranch,
} from "@/lib/db/queries";
import { parseJsonBody } from "@/lib/api-validation";

const createSchema = z.object({
  property_id: z.string().uuid(),
  tenancy_id: z.string().uuid().optional().nullable(),
  summary: z.string().min(1),
  description: z.string().optional(),
  category: z.string().optional(),
  priority: z.string().optional(),
  location_area: z.string().optional(),
  source: z.enum(["phone", "email", "staff"]).optional(),
  job: z
    .object({
      doer: z.enum(["staff", "contractor"]),
      contractor_id: z.string().uuid().nullable().optional(),
      assignee_staff_id: z.string().nullable().optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  const { session, error } = await requireAdminApi();
  if (error) return error;

  const branch = await getDefaultBranch();
  if (!branch) {
    return NextResponse.json({ error: "No branch configured" }, { status: 400 });
  }

  const parsed = await parseJsonBody(request, createSchema);
  if (parsed.error) return parsed.error;
  const body = parsed.data;
  const row = await createTicket({
    branchId: branch.id,
    propertyId: body.property_id,
    tenancyId: body.tenancy_id,
    reportedByType: "staff",
    source: body.source ?? "staff",
    summary: body.summary,
    description: body.description,
    category: body.category,
    priority: body.priority,
    locationArea: body.location_area,
  });
  // Give out the job in the same step.
  if (row && body.job) {
    const staffJob = body.job.doer === "staff";
    if (staffJob ? body.job.assignee_staff_id : body.job.contractor_id) {
      await createWorkOrder(
        {
          branchId: branch.id,
          ticketId: row.id,
          contractorId: staffJob ? null : body.job.contractor_id,
          doer: body.job.doer,
          assigneeStaffId: body.job.assignee_staff_id || (staffJob ? null : (session?.user.id ?? null)),
        },
        session?.user.id
      );
    }
  }
  return NextResponse.json(row, { status: 201 });
}
