/**
 * Planned maintenance cycles and contractor checks (no database).
 * npx tsx --conditions=react-server scripts/test-maintenance-schedules.ts
 */
import assert from "node:assert/strict";
import { addMonthsToIso, cycleDue, isCycleReady } from "../apps/web/src/lib/maintenance/schedule-cycle";
import { assignmentWarning, contractorChecks, contractorsNeedingAttention } from "../apps/web/src/lib/maintenance/contractor-checks";

const now = new Date("2026-11-30T09:00:00Z");

// Month arithmetic keeps the day, clamped to the month's end.
assert.equal(addMonthsToIso("2026-01-31", 1), "2026-02-28");
assert.equal(addMonthsToIso("2026-08-15", 6), "2027-02-15");
assert.equal(addMonthsToIso("2024-02-29", 12), "2025-02-28");

// Fixed schedule: created lead days before due, once per cycle.
const base = { active: true, leadDays: 14, lastCycleDue: null as string | null, complianceType: null as string | null, nextDue: "2026-12-14" };
assert.deepEqual(isCycleReady(base, null, now), { ready: true, due: "2026-12-14" });
assert.equal(isCycleReady({ ...base, nextDue: "2026-12-15" }, null, now).ready, false);
assert.equal(isCycleReady({ ...base, lastCycleDue: "2026-12-14" }, null, now).ready, false);
assert.equal(isCycleReady({ ...base, active: false }, null, now).ready, false);

// Certificate-linked: follows the latest expiry; a missing certificate is due today.
const gas = { ...base, complianceType: "gas_safety", nextDue: null, leadDays: 42 };
assert.equal(cycleDue(gas, "2027-01-05", now), "2027-01-05");
assert.equal(isCycleReady(gas, "2027-01-05", now).ready, true); // 36 days away, inside 42
assert.equal(isCycleReady(gas, "2027-03-01", now).ready, false);
assert.equal(isCycleReady(gas, null, now).due, "2026-11-30");
// Booked for the Jan expiry; once the new certificate is added (Jan 2028) it waits again.
assert.equal(isCycleReady({ ...gas, lastCycleDue: "2027-01-05" }, "2027-01-05", now).ready, false);
assert.equal(isCycleReady({ ...gas, lastCycleDue: "2027-01-05" }, "2028-01-05", now).ready, false);

// Contractor checks
const plumber = { id: "1", name: "Ace Plumbing", trade: "plumbing & heating", accreditations: { insurance_expires_at: "2026-12-10", gas_safe_number: "123456", gas_safe_expires_at: "2026-11-01" } };
const lines = contractorChecks(plumber, now);
assert.deepEqual(lines.map((l) => [l.key, l.state]), [["insurance", "expiring"], ["gas_safe", "expired"]]);
assert.equal(assignmentWarning(plumber, { category: "heating", summary: "Boiler not firing" }, now), "Ace Plumbing: Gas Safe registration has expired.");
assert.equal(assignmentWarning(plumber, { category: "plumbing", summary: "Dripping tap" }, now), null);
const uninsured = { id: "2", name: "Bob", trade: "joinery", accreditations: {} };
assert.equal(assignmentWarning(uninsured, { category: "structural", summary: "Door sticks" }, now), "Bob: no insurance on file.");
assert.equal(contractorsNeedingAttention([plumber, uninsured], now).length, 2); // missing isn't emailed
const sparky = { id: "3", name: "Spark", trade: "electrician", accreditations: { insurance_expires_at: "2027-06-01", electrical_scheme: "NICEIC", electrical_number: "X1", electrical_expires_at: "2026-10-01" } };
assert.equal(assignmentWarning(sparky, { category: "electrical", summary: "Socket sparking" }, now), "Spark: electrical registration has expired.");
assert.equal(contractorChecks(sparky, now).find((l) => l.key === "electrical")?.label, "NICEIC registration");

console.log("maintenance schedules + contractor checks: ok");
// A missing certificate is booked once, not every day.
assert.equal(isCycleReady({ ...gas, lastCycleDue: "2026-11-29" }, null, now).ready, false);
console.log("missing certificate booked once: ok");
