/** npx tsx --conditions=react-server scripts/test-accounting-export.ts */
import assert from "node:assert/strict";
import { feeLinesToRows, invoiceNumber, ukDate } from "../apps/web/src/lib/finance/accounting-export";

const line = { id: "abcd1234-0000-0000-0000-000000000000", date: "2026-11-03", landlord: "Jo Bloggs", property: "1 Howe St", kind: "management_fee" as const, memo: "Nov", net: 50, vat: 10 };
assert.equal(ukDate("2026-11-03"), "03/11/2026");
assert.equal(invoiceNumber(line), "LF-ABCD1234");
const x = feeLinesToRows([line, { ...line, id: "ffff0000-0000", vat: 0 }], "xero", "200");
assert.equal(x[0][0], "*ContactName");
assert.equal(x[1][7], "50.00");
assert.equal(x[1][9], "20% (VAT on Income)");
assert.equal(x[2][9], "No VAT");
const q = feeLinesToRows([line], "quickbooks", "");
assert.equal(q[1][5], "Management fee");
assert.equal(q[1][10], "20.0% S");
console.log("accounting export: ok");
