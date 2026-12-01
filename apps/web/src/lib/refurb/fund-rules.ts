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

/**
 * Agency pays up front: with the landlord's written agreement, the agency pays
 * the contractor from its own (office) account and is repaid from the
 * landlord's rent until cleared. Cost recovery only: never interest or fees.
 *
 *   agency_advance    positive: the job cost the agency covered, so the
 *                     landlord's balance isn't pushed below zero by it
 *   advance_recovery  negative: taken from rent to repay the agency
 * Owed to the agency = sum of both.
 */
export const ADVANCE = "agency_advance";
export const RECOVERY = "advance_recovery";
export const ADVANCE_ENTRY_TYPES = [ADVANCE, RECOVERY] as const;

export function isAdvanceEntry(entryType: string): boolean {
  return entryType === ADVANCE || entryType === RECOVERY;
}

export interface UpfrontTerms {
  /** all = keep everything due to the landlord until cleared; fixed = up to `amount` from each rent payment */
  recovery: "all" | "fixed";
  amount: number | null;
}

export function parseUpfrontTerms(raw: unknown): UpfrontTerms | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.recovery === "all") return { recovery: "all", amount: null };
  const amount = Number(r.amount);
  if (r.recovery === "fixed" && Number.isFinite(amount) && amount > 0) return { recovery: "fixed", amount: round2(amount) };
  return null;
}

/** How much of what one rent payment leaves for the landlord goes to repay the agency. */
export function recoveryAmount(terms: UpfrontTerms, available: number, owed: number): number {
  if (!(available > 0) || !(owed > 0)) return 0;
  const want = terms.recovery === "all" ? available : Math.min(terms.amount ?? 0, available);
  return Math.max(0, round2(Math.min(want, owed)));
}

export function owedToAgencyFrom(entries: { entryType: string; amount: number | string }[]): number {
  return round2(entries.filter((e) => isAdvanceEntry(e.entryType)).reduce((s, e) => s + Number(e.amount), 0));
}

/** Rough months to repay, for the warning shown before the landlord agrees. Null if it can't be worked out. */
export function monthsToRepay(owed: number, perMonth: number): number | null {
  if (!(owed > 0)) return 0;
  if (!(perMonth > 0)) return null;
  return Math.ceil(owed / perMonth - 1e-9);
}

export function describeUpfront(terms: UpfrontTerms): string {
  return terms.recovery === "all"
    ? "The agency pays the contractors up front and keeps the rent due to you until it's repaid. No interest or fees."
    : `The agency pays the contractors up front and takes up to £${(terms.amount ?? 0).toFixed(2)} from each rent payment until it's repaid. No interest or fees.`;
}
