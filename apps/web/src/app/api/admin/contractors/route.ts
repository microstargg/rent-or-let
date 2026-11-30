import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/api-auth";
import { createContractor, listContractors, getDefaultBranch } from "@/lib/db/queries";
import { parseJsonBody } from "@/lib/api-validation";
import { parseAccreditations } from "@/lib/maintenance/contractor-checks";

const schema = z.object({
  name: z.string().min(1),
  email: z.string().email().or(z.literal("")).nullable().optional(),
  phone: z.string().nullable().optional(),
  trade: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  accreditations: z
    .object({
      insurance_expires_at: z.string().nullable().optional(),
      insurance_cover: z.string().nullable().optional(),
      gas_safe_number: z.string().nullable().optional(),
      gas_safe_expires_at: z.string().nullable().optional(),
      electrical_scheme: z.string().nullable().optional(),
      electrical_number: z.string().nullable().optional(),
      electrical_expires_at: z.string().nullable().optional(),
    })
    .optional(),
});

export async function GET() {
  const { error } = await requireAdminApi();
  if (error) return error;
  const branch = await getDefaultBranch();
  if (!branch) return NextResponse.json([]);
  const rows = await listContractors(branch.id);
  return NextResponse.json(rows);
}

export async function POST(request: Request) {
  const { error } = await requireAdminApi();
  if (error) return error;

  const branch = await getDefaultBranch();
  if (!branch) {
    return NextResponse.json({ error: "No branch configured" }, { status: 400 });
  }

  const parsed = await parseJsonBody(request, schema);
  if (parsed.error) return parsed.error;
  const body = parsed.data;
  const row = await createContractor({
    branchId: branch.id,
    name: body.name,
    email: body.email || null,
    phone: body.phone || null,
    trade: body.trade || null,
    notes: body.notes || null,
    ...(body.accreditations && { accreditations: { ...parseAccreditations(body.accreditations) } }),
  });
  return NextResponse.json(row, { status: 201 });
}
