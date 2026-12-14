import { NextResponse } from "next/server";
import { z } from "zod";
import { requireStaffAreaApi } from "@/lib/api-auth";
import { getDefaultBranch, updateBranchSettings } from "@/lib/db/queries";
import { parseJsonBody } from "@/lib/api-validation";
import { findBank } from "@/lib/bank-feed/banks";

const schema = z.object({
  bank: z.string().max(40),
  name: z.string().max(120).optional(),
  sortCode: z.string().max(20).optional(),
  accountNumber: z.string().max(20).optional(),
});

/** Month end: which bank the client account is with, and its details. */
export async function POST(request: Request) {
  const { error } = await requireStaffAreaApi("finance");
  if (error) return error;
  const branch = await getDefaultBranch();
  if (!branch) return NextResponse.json({ error: "No branch" }, { status: 400 });
  const parsed = await parseJsonBody(request, schema);
  if (parsed.error) return parsed.error;
  const body = parsed.data;
  if (!findBank(body.bank)) return NextResponse.json({ error: "Pick a bank from the list" }, { status: 400 });
  const settings = await updateBranchSettings(branch.id, {
    client_account_bank: body.bank,
    ...(body.name !== undefined && { client_account_name: body.name.trim() || undefined }),
    ...(body.sortCode !== undefined && { client_account_sort_code: body.sortCode.trim() || undefined }),
    ...(body.accountNumber !== undefined && { client_account_number: body.accountNumber.trim() || undefined }),
  });
  return NextResponse.json({ ok: true, bank: settings.client_account_bank });
}
