/**
 * Contractor insurance and trade registrations. Staff enter these on the
 * contractor; contractors never get an account. Used to warn before a job is
 * given to someone whose cover or registration has lapsed.
 */
export interface ContractorAccreditations {
  insurance_expires_at?: string | null;
  insurance_cover?: string | null;
  gas_safe_number?: string | null;
  gas_safe_expires_at?: string | null;
  electrical_scheme?: string | null;
  electrical_number?: string | null;
  electrical_expires_at?: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const day = (v: unknown) => {
  const s = str(v);
  return s && DATE_RE.test(s) ? s : null;
};

export function parseAccreditations(raw: unknown): ContractorAccreditations {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    insurance_expires_at: day(o.insurance_expires_at),
    insurance_cover: str(o.insurance_cover),
    gas_safe_number: str(o.gas_safe_number),
    gas_safe_expires_at: day(o.gas_safe_expires_at),
    electrical_scheme: str(o.electrical_scheme),
    electrical_number: str(o.electrical_number),
    electrical_expires_at: day(o.electrical_expires_at),
  };
}

export type CheckState = "ok" | "expiring" | "expired" | "missing";

export interface CheckLine {
  key: "insurance" | "gas_safe" | "electrical";
  label: string;
  state: CheckState;
  expiresAt: string | null;
  number: string | null;
}

const SOON_DAYS = 30;

function stateFor(expiresAt: string | null, hasRecord: boolean, today: string): CheckState {
  if (!hasRecord) return "missing";
  if (!expiresAt) return "ok";
  if (expiresAt < today) return "expired";
  const soon = new Date(`${today}T00:00:00Z`);
  soon.setUTCDate(soon.getUTCDate() + SOON_DAYS);
  return expiresAt <= soon.toISOString().slice(0, 10) ? "expiring" : "ok";
}

function todayIso(now: Date): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
}

/** True for trades that do gas work, from the free-text trade. */
export function doesGasWork(trade: string | null | undefined): boolean {
  return /gas|heating|boiler|plumb/i.test(trade ?? "");
}

export function doesElectricalWork(trade: string | null | undefined): boolean {
  return /electric/i.test(trade ?? "");
}

/** The checks that apply to this contractor, with their state today. */
export function contractorChecks(
  c: { trade?: string | null; accreditations?: unknown },
  now = new Date()
): CheckLine[] {
  const a = parseAccreditations(c.accreditations);
  const today = todayIso(now);
  const lines: CheckLine[] = [
    {
      key: "insurance",
      label: "Public liability insurance",
      state: stateFor(a.insurance_expires_at ?? null, Boolean(a.insurance_expires_at || a.insurance_cover), today),
      expiresAt: a.insurance_expires_at ?? null,
      number: a.insurance_cover ?? null,
    },
  ];
  if (doesGasWork(c.trade) || a.gas_safe_number) {
    lines.push({
      key: "gas_safe",
      label: "Gas Safe registration",
      state: stateFor(a.gas_safe_expires_at ?? null, Boolean(a.gas_safe_number), today),
      expiresAt: a.gas_safe_expires_at ?? null,
      number: a.gas_safe_number ?? null,
    });
  }
  if (doesElectricalWork(c.trade) || a.electrical_number) {
    lines.push({
      key: "electrical",
      label: a.electrical_scheme ? `${a.electrical_scheme} registration` : "Electrical scheme registration",
      state: stateFor(a.electrical_expires_at ?? null, Boolean(a.electrical_number), today),
      expiresAt: a.electrical_expires_at ?? null,
      number: a.electrical_number ?? null,
    });
  }
  return lines;
}

/** Is this a gas job? Heating category, or gas/boiler words in the summary. */
export function isGasJob(ticket: { category?: string | null; summary?: string | null }): boolean {
  return ticket.category === "heating" || /\b(gas|boiler|cooker|hob|flue)\b/i.test(ticket.summary ?? "");
}

export function isElectricalJob(ticket: { category?: string | null; summary?: string | null }): boolean {
  return ticket.category === "electrical" || /\b(socket|fuse|wiring|consumer unit|eicr)\b/i.test(ticket.summary ?? "");
}

/**
 * Warning to show before giving this job to this contractor, or null when fine.
 * Lapsed insurance always warns; gas and electrical registrations only on those jobs.
 */
export function assignmentWarning(
  c: { name: string; trade?: string | null; accreditations?: unknown },
  ticket: { category?: string | null; summary?: string | null },
  now = new Date()
): string | null {
  const a = parseAccreditations(c.accreditations);
  const today = todayIso(now);
  const problems: string[] = [];
  const ins = stateFor(a.insurance_expires_at ?? null, Boolean(a.insurance_expires_at || a.insurance_cover), today);
  if (ins === "expired") problems.push("insurance has expired");
  else if (ins === "missing") problems.push("no insurance on file");
  if (isGasJob(ticket)) {
    const gas = stateFor(a.gas_safe_expires_at ?? null, Boolean(a.gas_safe_number), today);
    if (gas === "expired") problems.push("Gas Safe registration has expired");
    else if (gas === "missing") problems.push("no Gas Safe number on file");
  }
  if (isElectricalJob(ticket)) {
    const el = stateFor(a.electrical_expires_at ?? null, Boolean(a.electrical_number), today);
    if (el === "expired") problems.push("electrical registration has expired");
  }
  if (!problems.length) return null;
  return `${c.name}: ${problems.join(", ")}.`;
}

/** Contractors with something expired or expiring, for the morning email. */
export function contractorsNeedingAttention<T extends { id: string; name: string; trade?: string | null; accreditations?: unknown }>(
  list: T[],
  now = new Date()
): { contractor: T; line: CheckLine }[] {
  const out: { contractor: T; line: CheckLine }[] = [];
  for (const c of list) {
    for (const line of contractorChecks(c, now)) {
      // Missing records are shown on the contractors page, not emailed daily.
      if (line.state === "expired" || line.state === "expiring") out.push({ contractor: c, line });
    }
  }
  return out.sort((x, y) => (x.line.expiresAt ?? "").localeCompare(y.line.expiresAt ?? ""));
}
