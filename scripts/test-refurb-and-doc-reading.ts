import assert from "node:assert/strict";
import {
  certificateSuggestion,
  contractorDocSuggestion,
  refuseToRead,
  mediaTypeFor,
} from "../apps/web/src/lib/ai/document-fields";
import {
  describeFundRule,
  fundBalanceFrom,
  fundCover,
  holdBackAmount,
  parseFundRule,
  projectSpend,
  monthsToRepay,
  owedToAgencyFrom,
  parseUpfrontTerms,
  recoveryAmount,
} from "../apps/web/src/lib/refurb/fund-rules";
import { groupLandlordStatementTotals } from "../apps/web/src/lib/operations/finance/statement-totals";
import { summariseForTax } from "../apps/web/src/lib/finance/tax";

const now = new Date("2026-12-01T12:00:00Z");
const base = {
  issued_on: null,
  expires_on: null,
  reference: null,
  engineer: null,
  registration: null,
  result: "unknown" as const,
  rating: null,
  property_address: null,
  problems: null,
};

// ID documents never read
assert.ok(refuseToRead({ type: "right_to_rent" }));
assert.ok(refuseToRead({ filename: "John_Smith_passport.pdf" }));
assert.ok(refuseToRead({ filename: "driving-licence-scan.jpg" }));
assert.equal(refuseToRead({ type: "gas_safety", filename: "CP12 2026.pdf" }), null);
const id = certificateSuggestion({ ...base, document_type: "id_document" }, now);
assert.ok("refused" in id);

// media types
assert.equal(mediaTypeFor("x.PDF"), "application/pdf");
assert.equal(mediaTypeFor("x.docx"), null);
assert.equal(mediaTypeFor("x", "image/png"), "image/png");

// Gas cert with only issue date: expiry worked out (day before anniversary)
const gas = certificateSuggestion({ ...base, document_type: "gas_safety", issued_on: "2026-03-15", result: "pass" }, now);
assert.ok(!("refused" in gas));
if (!("refused" in gas)) {
  assert.equal(gas.expiresAt, "2027-03-14");
  assert.equal(gas.expiryWorkedOut, true);
  assert.equal(gas.warnings.length, 0);
}
// EICR 5 years, leap day
const eicr = certificateSuggestion({ ...base, document_type: "eicr", issued_on: "2024-02-29", result: "fail" }, now);
if (!("refused" in eicr)) {
  assert.equal(eicr.expiresAt, "2029-02-27");
  assert.ok(eicr.warnings.some((w) => w.includes("unsatisfactory")));
}
// Printed expiry wins; bad dates dropped; expired warns
const epc = certificateSuggestion({ ...base, document_type: "epc", issued_on: "2015-13-01", expires_on: "2025-06-01", rating: "c" }, now);
if (!("refused" in epc)) {
  assert.equal(epc.issuedAt, null);
  assert.equal(epc.expiresAt, "2025-06-01");
  assert.equal(epc.rating, "C");
  assert.ok(epc.warnings.some((w) => w.includes("expired")));
}

// Contractor docs: fill gaps, flag bad sums
const inv = contractorDocSuggestion({ kind: "invoice", supplier: "Ace", number: "1", date: "2026-11-30", net: 200, vat: 40, total: null, description: "Boiler" });
assert.equal(inv.total, 240);
assert.equal(inv.warnings.length, 0);
const bad = contractorDocSuggestion({ kind: "quote", supplier: null, number: null, date: null, net: 200, vat: 40, total: 300, description: null });
assert.ok(bad.warnings.some((w) => w.includes("don't add up")));
const noVat = contractorDocSuggestion({ kind: "invoice", supplier: null, number: null, date: null, net: null, vat: 0, total: 95.5, description: null });
assert.equal(noVat.net, 95.5);

// Fund rules
assert.equal(parseFundRule({ mode: "percent", value: 60 }), null);
assert.equal(parseFundRule({ mode: "fixed", value: 0 }), null);
const pct = parseFundRule({ mode: "percent", value: 10, target: 1000 })!;
assert.equal(holdBackAmount(pct, 750, 0), 75);
assert.equal(holdBackAmount(pct, 750, 980), 20); // capped at target
assert.equal(holdBackAmount(pct, 750, 1000), 0);
const fixed = parseFundRule({ mode: "fixed", value: 900, target: null })!;
assert.equal(holdBackAmount(fixed, 500, 0), 500); // never more than the rent
assert.equal(holdBackAmount(fixed, -500, 0), 0);
assert.equal(fundCover(300, 120), 120);
assert.equal(fundCover(300, 0), 0);
assert.equal(fundCover(80.555, 1000), 80.56);
assert.equal(
  fundBalanceFrom([
    { entryType: "refurb_fund_in", amount: "-75" },
    { entryType: "refurb_fund_in", amount: -75 },
    { entryType: "refurb_fund_out", amount: "100" },
    { entryType: "rent_received", amount: 750 },
  ]),
  50
);
assert.equal(describeFundRule(pct), "10% of each rent payment, up to £1,000");

// Project spend
const spend = projectSpend([
  { status: "completed", costEstimate: "100", finalCost: "120", clientCharge: "150" },
  { status: "assigned", costEstimate: "300", finalCost: null, clientCharge: null },
  { status: "cancelled", costEstimate: "999", finalCost: null, clientCharge: null },
]);
assert.deepEqual(spend, { quoted: 300, spent: 150 });

// Statements: fund lines are their own row and net still adds up
const totals = groupLandlordStatementTotals({
  entries: [
    { propertyId: "p1", entryType: "rent_received", amount: 750 },
    { propertyId: "p1", entryType: "management_fee", amount: -90 },
    { propertyId: "p1", entryType: "refurb_fund_in", amount: -75 },
    { propertyId: "p1", entryType: "work_order_cost", amount: -200 },
    { propertyId: "p1", entryType: "refurb_fund_out", amount: 75 },
  ],
  propertyAddressById: { p1: "1 High St" },
});
assert.equal(totals.fund, 0);
assert.equal(totals.adjustments, 0);
assert.equal(totals.net, 460);
assert.equal(totals.properties?.[0].fund, 0);

// Tax: fund moves aren't income or expenses
const tax = summariseForTax([
  { entryType: "rent_received", amount: 750 },
  { entryType: "refurb_fund_in", amount: -75 },
  { entryType: "work_order_cost", amount: -200 },
  { entryType: "refurb_fund_out", amount: 75 },
]);
assert.equal(tax.other, 0);
assert.equal(tax.profit, 550);

// Agency pays up front: terms, recovery, owed
assert.equal(parseUpfrontTerms({ recovery: "fixed", amount: 0 }), null);
assert.deepEqual(parseUpfrontTerms({ recovery: "all" }), { recovery: "all", amount: null });
const all = parseUpfrontTerms({ recovery: "all" })!;
const fixed500 = parseUpfrontTerms({ recovery: "fixed", amount: 500 })!;
assert.equal(recoveryAmount(all, 660, 5000), 660);
assert.equal(recoveryAmount(all, 660, 200), 200); // never more than owed
assert.equal(recoveryAmount(fixed500, 660, 5000), 500);
assert.equal(recoveryAmount(fixed500, 300, 5000), 300); // never more than the rent leaves
assert.equal(recoveryAmount(all, 0, 5000), 0);
assert.equal(owedToAgencyFrom([
  { entryType: "agency_advance", amount: "5000" },
  { entryType: "advance_recovery", amount: "-660" },
  { entryType: "work_order_cost", amount: "-5000" },
]), 4340);
assert.equal(monthsToRepay(5000, 660), 8);
assert.equal(monthsToRepay(5000, 0), null);

// Statement for the month the £5,000 job is done and first rent comes in:
// landlord is paid nothing, the agency gets 660 back, and net is 0.
const upfrontMonth = groupLandlordStatementTotals({
  entries: [
    { propertyId: "p1", entryType: "work_order_cost", amount: -5000 },
    { propertyId: "p1", entryType: "agency_advance", amount: 5000 },
    { propertyId: "p1", entryType: "rent_received", amount: 750 },
    { propertyId: "p1", entryType: "management_fee", amount: -90 },
    { propertyId: "p1", entryType: "advance_recovery", amount: -660 },
  ],
  propertyAddressById: { p1: "1 High St" },
});
assert.equal(upfrontMonth.net, 0);
assert.equal(upfrontMonth.advance, 5000);
assert.equal(upfrontMonth.repaid, -660);
assert.equal(upfrontMonth.adjustments, 0);
const upTax = summariseForTax([
  { entryType: "rent_received", amount: 750 },
  { entryType: "management_fee", amount: -90 },
  { entryType: "work_order_cost", amount: -5000 },
  { entryType: "agency_advance", amount: 5000 },
  { entryType: "advance_recovery", amount: -660 },
]);
assert.equal(upTax.repairs, 5000);
assert.equal(upTax.other, 0);

console.log("refurb + document reading tests passed");
