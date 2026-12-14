import { randomUUID } from "crypto";
import { getBankMatchRules, type BankMatchRule } from "@/lib/branch-settings";
import { displayPersonName } from "@/lib/person-name";
import { compactMatchText } from "@/lib/bank-feed/match";
import { getBranchWithSettings, getTenancyById, updateBranchSettings } from "./operations";

const MAX_RULES = 500;

export async function listBankMatchRules(branchId: string): Promise<BankMatchRule[]> {
  const branch = await getBranchWithSettings(branchId);
  return branch ? getBankMatchRules(branch.settings) : [];
}

/**
 * Save "payments that say <text> are from this tenancy". Replaces an existing rule with
 * the same text, so staff can correct one by saving it again.
 */
export async function addBankMatchRule(
  branchId: string,
  data: { text: string; tenancyId: string }
): Promise<{ rule: BankMatchRule } | { error: string }> {
  const text = data.text.replace(/\s+/g, " ").trim().slice(0, 80);
  if (compactMatchText(text).length < 3) {
    return { error: "Use at least 3 letters or numbers from the bank line" };
  }
  const tenancy = await getTenancyById(data.tenancyId);
  if (!tenancy || tenancy.tenancy.branchId !== branchId) return { error: "Tenancy not found" };
  const branch = await getBranchWithSettings(branchId);
  if (!branch) return { error: "No branch" };
  const key = compactMatchText(text);
  const rules = getBankMatchRules(branch.settings).filter((r) => compactMatchText(r.text) !== key);
  if (rules.length >= MAX_RULES) return { error: `You can keep up to ${MAX_RULES} rules. Delete some old ones first.` };
  const rule: BankMatchRule = {
    id: randomUUID(),
    text,
    tenancy_id: tenancy.tenancy.id,
    label: `${displayPersonName(tenancy.renter.firstName, tenancy.renter.lastName)} · ${tenancy.property.displayAddress}`,
    created_at: new Date().toISOString(),
  };
  await updateBranchSettings(branchId, { bank_match_rules: [...rules, rule] });
  return { rule };
}

export async function deleteBankMatchRule(branchId: string, id: string): Promise<boolean> {
  const branch = await getBranchWithSettings(branchId);
  if (!branch) return false;
  const rules = getBankMatchRules(branch.settings);
  const next = rules.filter((r) => r.id !== id);
  if (next.length === rules.length) return false;
  await updateBranchSettings(branchId, { bank_match_rules: next });
  return true;
}
