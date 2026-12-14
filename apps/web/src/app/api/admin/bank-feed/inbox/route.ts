import { NextResponse } from "next/server";
import { requireStaffAreaApi } from "@/lib/api-auth";
import { getBranchWithSettings, getDefaultBranch, updateBranchSettings } from "@/lib/db/queries";
import { currentAgencyId } from "@/lib/db/agency-scope";
import { bankInboxAddress, newBankInboxToken } from "@/lib/bank-feed/email-in";

/**
 * POST: make the agency's private bank statement email address (or a new one with
 * ?action=reset, which stops the old address working).
 */
export async function POST(request: Request) {
  const { error } = await requireStaffAreaApi("finance");
  if (error) return error;
  if (!process.env.RESEND_INBOUND_DOMAIN?.trim()) {
    return NextResponse.json({ error: "Email-in isn't switched on yet. Ask Let Flow support." }, { status: 400 });
  }
  const branch = await getDefaultBranch();
  if (!branch) return NextResponse.json({ error: "No branch" }, { status: 400 });
  const reset = new URL(request.url).searchParams.get("action") === "reset";
  const full = await getBranchWithSettings(branch.id);
  let token = full?.settings.bank_inbox_token;
  if (!token || reset) {
    token = newBankInboxToken();
    await updateBranchSettings(branch.id, { bank_inbox_token: token });
  }
  return NextResponse.json({ address: bankInboxAddress(currentAgencyId(), token) });
}
