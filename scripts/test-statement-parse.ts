/**
 * Statement file reader tests — run with: npx tsx scripts/test-statement-parse.ts
 * (from apps/web, or the repo root with the same relative path adjusted).
 */
import {
  normalizeStatementDate,
  parseStatementFile,
  type ParsedStatement,
} from "../apps/web/src/lib/bank-feed/statement-parse";
import { matchByRules, type MatchCandidate } from "../apps/web/src/lib/bank-feed/match";
import { findBank, looksLikeOtherBank } from "../apps/web/src/lib/bank-feed/banks";

let failures = 0;
function assert(cond: unknown, msg: string) {
  if (!cond) {
    failures += 1;
    console.error(`FAIL: ${msg}`);
  } else console.log(`PASS: ${msg}`);
}

function sum(p: ParsedStatement, sign: 1 | -1) {
  return Math.round(p.rows.filter((r) => Math.sign(r.amount) === sign).reduce((s, r) => s + r.amount, 0) * 100) / 100;
}

// Dates
assert(normalizeStatementDate("01/02/2024") === "2024-02-01", "UK slash date");
assert(normalizeStatementDate("1-2-24") === "2024-02-01", "short dash date");
assert(normalizeStatementDate("01 Feb 2024") === "2024-02-01", "Nationwide date");
assert(normalizeStatementDate("13-Mar-14") === "2014-03-13", "Lloyds dash month date");
assert(normalizeStatementDate("09MAY00") === "2000-05-09", "Lloyds packed date");
assert(normalizeStatementDate("2024-02-01T10:00:00") === "2024-02-01", "ISO date");
assert(normalizeStatementDate("20240201120000.000[0:GMT]") === "2024-02-01", "OFX date");
assert(normalizeStatementDate("ROL-AB12") === null, "not a date");

// NatWest / RBS Bankline CSV (narrative spread over five columns)
const bankline = [
  '"Sort Code","Account Number","Account Alias","Account Short Name","Currency","Account Type","BIC","Bank Name","Branch Name","Date","Narrative #1","Narrative #2","Narrative #3","Narrative #4","Narrative #5","Type","Debit","Credit"',
  '"60-00-01","12345678","CLIENT","CLIENT A/C","GBP","CURRENT","NWBKGB2L","NATWEST","TEESSIDE","01/12/2026","J SMITH","ROL-AB12CD","FP 01/12/26 1032","","","BAC","","750.00"',
  '"60-00-01","12345678","CLIENT","CLIENT A/C","GBP","CURRENT","NWBKGB2L","NATWEST","TEESSIDE","02/12/2026","ACME PLUMBING","JOB 123","","","","BAC","180.00",""',
].join("\n");
const bl = parseStatementFile(bankline, "export.csv");
assert(bl.format.includes("Bankline"), `Bankline detected (${bl.format})`);
assert(bl.rows.length === 2, "Bankline 2 rows");
assert(bl.rows[0]!.amount === 750 && bl.rows[0]!.description.includes("ROL-AB12CD"), "Bankline credit + ref from narrative #2");
assert(bl.rows[1]!.amount === -180, "Bankline debit negative");

// Lloyds Commercial Banking Online
const lloydsCbo = [
  "Account,Date,Type,Narrative,Value Date,Payments,Receipts,Balance",
  "30-99-50 12345678,13-Mar-14,FPI,J SMITH ROL-AB12CD,13-Mar-14,,8000.00,9000.00",
  "30-99-50 12345678,14-Mar-14,CHQ,000123,14-Mar-14,1544.37,,7455.63",
].join("\n");
const lc = parseStatementFile(lloydsCbo);
assert(lc.format.startsWith("Lloyds Commercial"), `Lloyds CBO detected (${lc.format})`);
assert(lc.rows[0]!.amount === 8000 && lc.rows[1]!.amount === -1544.37, "Lloyds receipts/payments");
assert(lc.closingBalance === 7455.63, "Lloyds closing balance from last line");

// Lloyds business internet banking
const lloyds = [
  "Transaction Date,Transaction Type,Sort Code,Account Number,Transaction Description,Debit Amount,Credit Amount,Balance",
  "03/12/2026,FPI,'30-99-50,12345678,B JONES ROL-XY99ZZ,,850.00,2100.00",
  "02/12/2026,DD,'30-99-50,12345678,BRITISH GAS,45.10,,1250.00",
].join("\n");
const ll = parseStatementFile(lloyds);
assert(ll.format === "Lloyds CSV", `Lloyds detected (${ll.format})`);
assert(ll.closingBalance === 2100, "newest-first closing balance");

// Barclays
const barclays = [
  "Number,Date,Account,Amount,Subcategory,Memo",
  ",01/12/2026,20-00-00 12345678,750.00,FUNDS TRANSFER,J SMITH ROL-AB12CD",
  ",02/12/2026,20-00-00 12345678,-12.00,DIRECT DEBIT,BANK CHARGES",
].join("\n");
const bc = parseStatementFile(barclays);
assert(bc.format === "Barclays CSV" && bc.rows.length === 2 && bc.rows[1]!.amount === -12, "Barclays");

// HSBC: no header row
const hsbc = ['01/12/2026,"J SMITH ROL-AB12CD",750.00', '02/12/2026,"HMRC VAT",-1,200.00', "03/12/2026,B JONES,850.00"].join("\n");
const hs = parseStatementFile(hsbc);
assert(hs.format.includes("no header"), `HSBC headerless detected (${hs.format})`);
assert(hs.rows.length >= 2 && hs.rows[0]!.amount === 750, "HSBC rows");

// Nationwide: preamble lines above the header, £ signs, "01 Feb 2024" dates
const nationwide = [
  '"Account Name:","Business ****12345"',
  '"Account Balance:","£2,350.00"',
  '"Available Balance: ","£2,350.00"',
  "",
  '"Date","Transaction type","Description","Paid out","Paid in","Balance"',
  '"01 Dec 2026","Bank credit","J SMITH ROL-AB12CD","","£750.00","£2,350.00"',
  '"02 Dec 2026","Direct debit","COUNCIL TAX","£1,600.00","","£750.00"',
].join("\n");
const nw = parseStatementFile(nationwide);
assert(nw.format === "Nationwide CSV", `Nationwide detected (${nw.format})`);
assert(nw.rows.length === 2 && nw.rows[0]!.amount === 750 && nw.rows[1]!.amount === -1600, "Nationwide amounts");

// Unsigned amount + DR/CR column
const flagged = ["Date,Description,Amount,Dr/Cr", "01/12/2026,J SMITH,750.00,CR", "02/12/2026,ACME,180.00,DR"].join("\n");
const fl = parseStatementFile(flagged);
assert(fl.rows[0]!.amount === 750 && fl.rows[1]!.amount === -180, "DR/CR indicator column");

// Multi-line quoted narrative
const multi = 'Date,Description,Amount\n01/12/2026,"J SMITH\nROL-AB12CD",750.00\n';
const ml = parseStatementFile(multi);
assert(ml.rows.length === 1 && ml.rows[0]!.description === "J SMITH ROL-AB12CD", "newline inside quotes");

// OFX (SGML)
const ofx = `OFXHEADER:100
DATA:OFXSGML

<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261201<TRNAMT>750.00<FITID>1<NAME>J SMITH<MEMO>ROL-AB12CD</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261202120000<TRNAMT>-180.00<FITID>2<NAME>ACME PLUMBING</STMTTRN>
</BANKTRANLIST><LEDGERBAL><BALAMT>2100.50<DTASOF>20261202</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
const of = parseStatementFile(ofx, "statement.ofx");
assert(of.format === "OFX" && of.rows.length === 2, "OFX rows");
assert(of.rows[0]!.description.includes("ROL-AB12CD") && of.rows[1]!.amount === -180, "OFX memo + debit");
assert(of.closingBalance === 2100.5, "OFX ledger balance");

// MT940
const mt940 = `{1:F01NWBKGB2LAXXX0000000000}{4:
:20:STMT2026120
:25:600001/12345678
:28C:00001/001
:60F:C261130GBP1350,00
:61:2612011201C750,00NTRFNONREF//FP123
:86:J SMITH ROL-AB12CD
:61:2612021202D180,00NTRFJOB123//FP124
:86:ACME PLUMBING
:62F:C261202GBP1920,00
-}`;
const mt = parseStatementFile(mt940, "stmt.sta");
assert(mt.format === "SWIFT MT940" && mt.rows.length === 2, "MT940 rows");
assert(mt.rows[0]!.date === "2026-12-01" && mt.rows[0]!.amount === 750 && mt.rows[0]!.description.includes("ROL-AB12CD"), "MT940 credit");
assert(mt.rows[1]!.amount === -180 && mt.rows[1]!.description.includes("JOB123"), "MT940 debit with customer ref");
assert(mt.closingBalance === 1920, "MT940 closing balance");

// camt.053
const camt = `<?xml version="1.0"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt>
<Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="GBP">1920.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Ntry><Amt Ccy="GBP">750.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-12-01</Dt></BookgDt>
<NtryDtls><TxDtls><RltdPties><Dbtr><Nm>J SMITH</Nm></Dbtr></RltdPties><RmtInf><Ustrd>ROL-AB12CD</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
<Ntry><Amt Ccy="GBP">180.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-12-02</Dt></BookgDt><AddtlNtryInf>ACME PLUMBING</AddtlNtryInf></Ntry>
<Ntry><Amt Ccy="GBP">99.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>PDNG</Sts><BookgDt><Dt>2026-12-03</Dt></BookgDt></Ntry>
</Stmt></BkToCstmrStmt></Document>`;
const cm = parseStatementFile(camt, "camt.xml");
assert(cm.format.includes("camt") && cm.rows.length === 2, "camt booked rows only");
assert(cm.rows[0]!.description.includes("ROL-AB12CD") && cm.rows[1]!.amount === -180, "camt values");
assert(cm.closingBalance === 1920, "camt closing balance");

// Santander text file
const santander = `From: 01/12/2026 to 31/12/2026

Account: XXXX XXXX XXXX 1234

Date: 01/12/2026
Description: FASTER PAYMENTS RECEIPT REF ROL-AB12CD FROM J SMITH
Amount: 750.00 GBP
Balance: 2100.00 GBP

Date: 02/12/2026
Description: CARD PAYMENT TO SCREWFIX
Amount: -42.99 GBP
Balance: 2057.01 GBP
`;
const sa = parseStatementFile(santander, "Statement.txt");
assert(sa.format.startsWith("Santander") && sa.rows.length === 2, "Santander text rows");
assert(sum(sa, -1) === -42.99, "Santander debit");

// Something we can't read gives a helpful error
let threw = false;
try {
  parseStatementFile("hello,world\nfoo,bar", "x.csv");
} catch (e) {
  threw = e instanceof Error && e.message.includes("couldn't read");
}
assert(threw, "unreadable file explains what's needed");

// Saved matching rules
const cands: MatchCandidate[] = [
  { invoiceId: "inv-a", tenancyId: "ten-a", amountDue: 750, dueDate: "2026-12-01", renterName: "Jo Smith", propertyAddress: "1 High St", agentRef: null, paymentRef: "ROL-AB12CD", remaining: 750 },
  { invoiceId: "inv-b", tenancyId: "ten-b", amountDue: 400, dueDate: "2026-12-01", renterName: "Universal Credit", propertyAddress: "2 Low St", agentRef: null, paymentRef: "ROL-ZZ11YY", remaining: 400 },
];
const txn = { amount: 400, description: "DWP UC 1234567 HOUSING", counterparty: null, bookedAt: new Date() };
const r1 = matchByRules(txn, [{ text: "dwp uc 1234567", tenancyId: "ten-b" }], cands);
assert(r1?.confidence === "high" && r1.invoiceId === "inv-b", "rule matches ignoring case and spaces");
const r2 = matchByRules(txn, [{ text: "DWP", tenancyId: "ten-a" }, { text: "DWP UC 1234567", tenancyId: "ten-b" }], cands);
assert(r2?.tenancyId === "ten-b", "longest rule wins");
const r3 = matchByRules(txn, [{ text: "DWP UC", tenancyId: "ten-a" }, { text: "dwp-uc", tenancyId: "ten-b" }], cands);
assert(r3 === null, "equal rules for two tenancies need a person");
const r4 = matchByRules(txn, [{ text: "DWP", tenancyId: "ten-gone" }], cands);
assert(r4?.confidence === "medium" && r4.invoiceId === null, "rule for tenancy with nothing open only suggests");
assert(matchByRules({ ...txn, amount: -400 }, [{ text: "DWP", tenancyId: "ten-b" }], cands) === null, "rules only for money in");

// Chosen bank vs the file uploaded
assert(!looksLikeOtherBank(findBank("natwest-bankline"), "NatWest / RBS Bankline CSV"), "Bankline file for Bankline: fine");
assert(looksLikeOtherBank(findBank("natwest-bankline"), "Barclays CSV"), "Barclays file for Bankline: warn");
assert(!looksLikeOtherBank(findBank("barclays"), "OFX"), "generic OFX never warns");
assert(!looksLikeOtherBank(findBank("metro"), "Lloyds CSV"), "bank we can't recognise never warns");
assert(!looksLikeOtherBank(findBank("hsbc"), "HSBC-style CSV (no header row)"), "HSBC headerless for HSBC: fine");

if (failures) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nAll statement parse tests passed");
