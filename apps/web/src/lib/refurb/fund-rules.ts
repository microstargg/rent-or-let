/**
 * Refurb fund: part of the landlord's own rent held back in the client account
 * for planned work on that home. The agency never lends: the fund only ever
 * holds the landlord's money, and spending stops at what's in it.
 *
 * Ledger entries (landlord_ledger_entries), per property:
 *   refurb_fund_in   negative: moved out of the landlord's balance into the fund
 *   refurb_fund_out  positive: moved back to the balance (to pay a job, or released)
 * Fund balance = -(sum of both).
 */

export const FUND_IN = "refurb_fund_in";
export const FUND_OUT = "refurb_fund_out";
export const FUND_ENTRY_TYPES = [FUND_IN, FUND_OUT] as const;

export function isFundEntry(entryType: string): boolean {
  return entryType === FUND_IN || entryType === FUND_OUT;
}

export interface RefurbFundRule {
  /** percent of each rent payment, or a fixed £ per rent payment */
  mode: "percent" | "fixed";
  value: number;
  /** Stop holding back once the fund reaches this. Null = no cap. */
  target: number | null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function parseFundRule(raw: unknown): RefurbFundRule | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const mode = r.mode === "fixed" ? "fixed" : r.mode === "percent" ? "percent" : null;
  const value = Number(r.value);
  if (!mode || !Number.isFinite(value) || value <= 0) return null;
  if (mode === "percent" && value > 50) return null;
  const target = r.target == null || r.target === "" ? null : Number(r.target);
  return { mode, value, target: target != null && Number.isFinite(target) && target > 0 ? target : null };
}

/** How much of one rent payment goes into the fund. Never more than the rent, never past the target. */
export function holdBackAmount(rule: RefurbFundRule | null, rent: number, fundBalance: number): number {
  if (!rule || !(rent > 0)) return 0;
  let amount = rule.mode === "percent" ? (rent * rule.value) / 100 : rule.value;
  amount = Math.min(amount, rent);
  if (rule.target != null) amount = Math.min(amount, Math.max(0, rule.target - fundBalance));
  return Math.max(0, round2(amount));
}

/** How much of a job the fund pays: all of it if there's enough, otherwise what's left. */
export function fundCover(cost: number, fundBalance: number): number {
  if (!(cost > 0) || !(fundBalance > 0)) return 0;
  return round2(Math.min(cost, fundBalance));
}

export function fundBalanceFrom(entries: { entryType: string; amount: number | string }[]): number {
  return round2(-entries.filter((e) => isFundEntry(e.entryType)).reduce((s, e) => s + Number(e.amount), 0));
}

export function describeFundRule(rule: RefurbFundRule | null): string {
  if (!rule) return "Not holding anything back";
  const each = rule.mode === "percent" ? `${rule.value}% of each rent payment` : `£${rule.value.toFixed(2)} from each rent payment`;
  return rule.target != null ? `${each}, up to £${rule.target.toLocaleString("en-GB")}` : each;
}

export interface ProjectJobLine {
  status: string;
  costEstimate: string | null;
  finalCost: string | null;
  clientCharge: string | null;
}

/** Quoted (jobs not finished) and spent (finished jobs, as charged to the landlord). */
export function projectSpend(jobs: ProjectJobLine[]): { quoted: number; spent: number } {
  let quoted = 0;
  let spent = 0;
  for (const j of jobs) {
    if (j.status === "cancelled") continue;
    const charge = Number(j.clientCharge ?? NaN);
    const final = Number(j.finalCost ?? NaN);
    const est = Number(j.costEstimate ?? NaN);
    if (j.status === "completed") {
      spent += Number.isFinite(charge) && charge > 0 ? charge : Number.isFinite(final) && final > 0 ? final : Number.isFinite(est) ? est : 0;
    } else {
      quoted += Number.isFinite(final) && final > 0 ? final : Number.isFinite(est) ? est : 0;
    }
  }
  return { quoted: round2(quoted), spent: round2(spent) };
}
