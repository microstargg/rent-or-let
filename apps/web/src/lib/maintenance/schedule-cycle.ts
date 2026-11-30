/** Date maths for planned maintenance cycles. No database, so it can be tested on its own. */

export function todayIso(now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
}

export function addMonthsToIso(iso: string, months: number): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

export function addDaysToIso(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * When this cycle is due. Certificate-linked schedules follow the latest expiry
 * on file (or today if there's none, so a missing certificate gets booked).
 */
export function cycleDue(
  s: { complianceType: string | null; nextDue: string | null; lastCycleDue?: string | null },
  latestExpiry: string | null,
  now = new Date()
): string | null {
  // No certificate on file: book one now, once (not again every day until it's added).
  if (s.complianceType) return latestExpiry ?? s.lastCycleDue ?? todayIso(now);
  return s.nextDue ?? null;
}

/** Should the work be created today? */
export function isCycleReady(
  s: { active: boolean; leadDays: number; lastCycleDue: string | null; complianceType: string | null; nextDue: string | null },
  latestExpiry: string | null,
  now = new Date()
): { ready: boolean; due: string | null } {
  const due = cycleDue(s, latestExpiry, now);
  if (!s.active || !due) return { ready: false, due };
  if (s.lastCycleDue && s.lastCycleDue >= due) return { ready: false, due };
  return { ready: addDaysToIso(due, -s.leadDays) <= todayIso(now), due };
}

