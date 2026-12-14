/**
 * Read bank statement exports into plain lines. Pure (no database), so it can be
 * tested with: npx tsx scripts/test-statement-parse.ts
 *
 * Handles the files UK business banks let you download:
 *   - CSV / TSV, with or without a header row, with bank preamble lines above it
 *     (NatWest/RBS Bankline, Lloyds, Barclays, HSBC, Santander, Nationwide, Metro,
 *     Starling, Tide, Monzo, Revolut and anything shaped like them)
 *   - OFX / QFX (Money, Quicken, QuickBooks downloads)
 *   - SWIFT MT940 (Bankline, Lloyds Commercial Banking Online, Barclays iPortal)
 *   - ISO 20022 camt.053 / camt.052 XML (Bankline and other corporate exports)
 *   - Santander's "Text file" download
 */

export interface CsvStatementRow {
  /** YYYY-MM-DD */
  date: string;
  description: string;
  /** Positive = money in, negative = money out. */
  amount: number;
  /** Running balance after this line, when the export includes one. */
  balance: number | null;
}

export interface ParsedStatement {
  rows: CsvStatementRow[];
  /** What we read the file as, shown to staff (e.g. "NatWest Bankline CSV"). */
  format: string;
  /** Closing balance printed in the file, when it has one. */
  closingBalance: number | null;
}

// ---------------------------------------------------------------------------
// Shared helpers

const MONTHS: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
};

function year4(y: string): string {
  return y.length === 2 ? `20${y}` : y;
}

/** UK bank dates in all the shapes exports use. Day before month, never US order. */
export function normalizeStatementDate(raw: string): string | null {
  const v = raw.trim().replace(/^"|"$/g, "");
  if (!v) return null;
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  // 20240201 (OFX, camt) – only when it is a plausible date
  m = v.match(/^(\d{4})(\d{2})(\d{2})(?:\d{6})?(?:\.\d+)?(?:\[.*\])?$/);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return `${m[1]}-${m[2]}-${m[3]}`;
  // 01/02/2024, 1-2-24, 01.02.2024
  m = v.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})$/);
  if (m) return `${year4(m[3]!)}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  // 01 Feb 2024, 1-Feb-24, 01FEB24, 01 February 2024
  m = v.match(/^(\d{1,2})[\s\-/]?([A-Za-z]{3,9})[\s\-/,]?(\d{4}|\d{2})$/);
  if (m) {
    const mm = MONTHS[m[2]!.toLowerCase().slice(0, 3)];
    if (mm) return `${year4(m[3]!)}-${mm}-${m[1]!.padStart(2, "0")}`;
  }
  // Wed 01 Feb 2024 / Feb 1, 2024 – last resort, read as a calendar date (no time zone shift)
  const parsed = new Date(`${v} 12:00 UTC`);
  if (!Number.isNaN(parsed.getTime()) && /[A-Za-z]/.test(v)) return parsed.toISOString().slice(0, 10);
  return null;
}

export function parseMoney(raw: string | undefined): number | null {
  let v = (raw ?? "").trim().replace(/^"|"$/g, "").replace(/[£$€,\s]/g, "").replace(/GBP/i, "");
  if (!v) return null;
  let sign = 1;
  // Some banks show debits as (12.50), a trailing minus, or suffix CR / DR
  if (/^\(.*\)$/.test(v)) {
    sign = -1;
    v = v.slice(1, -1);
  }
  if (/^[0-9.]+-$/.test(v)) {
    sign = -sign;
    v = v.slice(0, -1);
  }
  if (/CR$/i.test(v)) v = v.slice(0, -2);
  else if (/DR$/i.test(v)) {
    sign = -sign;
    v = v.slice(0, -2);
  }
  if (!/^[-+]?\d*\.?\d+$/.test(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? sign * n : null;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'");
}

function squash(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------------------
// Entry point

/** Work out the file type from its content (and name), then read it. */
export function parseStatementFile(text: string, filename = ""): ParsedStatement {
  const body = text.replace(/^﻿/, "");
  const trimmed = body.trimStart();
  const name = filename.toLowerCase();

  if (/<OFX>|OFXHEADER:/i.test(trimmed.slice(0, 2000)) || /\.(ofx|qfx)$/.test(name)) {
    return parseOfx(body);
  }
  if (/<Document[\s>][\s\S]*camt\.05[234]/i.test(trimmed.slice(0, 4000)) || /<BkToCstmrStmt>|<BkToCstmrAcctRpt>/i.test(trimmed.slice(0, 4000))) {
    return parseCamt(body);
  }
  if (/(^|\n):20:/.test(body) && /(^|\n):61:/.test(body)) {
    return parseMt940(body);
  }
  if (/^From:\s.*\nAccount:/im.test(body.slice(0, 500)) || /\nDate:\s*\d/.test(body) && /\nAmount:\s*-?[\d,.]+/.test(body) && /\nDescription:/.test(body)) {
    return parseSantanderText(body);
  }
  return parseStatementCsvDetailed(body);
}

// ---------------------------------------------------------------------------
// CSV / TSV

const DATE_HEADERS = [
  "date",
  "transaction date",
  "trans date",
  "booking date",
  "booked",
  "posting date",
  "posted date",
  "entry date",
  "completed date",
  "started date",
  "value date",
];
const DESCRIPTION_EXACT = [
  "description",
  "transaction description",
  "narrative",
  "details",
  "transaction details",
  "reference",
  "payment reference",
  "memo",
  "payee",
  "counter party",
  "counterparty",
  "name",
  "particulars",
  "notes",
  "beneficiary",
  "remitter",
];
const CREDIT_HEADERS = ["credit", "credit amount", "credits", "paid in", "money in", "in", "receipts", "deposits", "credit (gbp)", "paid in (gbp)", "money in (gbp)"];
const DEBIT_HEADERS = ["debit", "debit amount", "debits", "paid out", "money out", "out", "payments", "withdrawals", "debit (gbp)", "paid out (gbp)", "money out (gbp)"];
const AMOUNT_HEADERS = ["amount", "value", "amount (gbp)", "amount(gbp)", "amount gbp", "transaction amount", "net amount", "local amount"];
const BALANCE_HEADERS = ["balance", "running balance", "balance (gbp)", "ledger balance", "account balance"];
/** A column saying whether an unsigned amount is money in or out (CR / DR). */
const SIGN_HEADERS = ["debit/credit", "credit/debit", "dr/cr", "cr/dr", "d/c", "c/d", "debit credit indicator", "credit debit indicator", "cr dr", "dr cr", "indicator"];

function normHeader(h: string): string {
  return h.trim().replace(/^"|"$/g, "").trim().toLowerCase().replace(/\s+/g, " ");
}

function headerIndex(headers: string[], names: string[]): number {
  for (const n of names) {
    const idx = headers.indexOf(n);
    if (idx >= 0) return idx;
  }
  return -1;
}

/** Comma, tab (e.g. Revolut .tsv) or semicolon, whichever the line uses most. */
function detectDelimiter(line: string): string {
  const counts = [",", "\t", ";", "|"].map((d) => [d, splitCsvLine(line, d).length] as const);
  return counts.sort((a, b) => b[1] - a[1])[0]![0];
}

export function splitCsvLine(line: string, delimiter = ","): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

/** Split into records, keeping line breaks that sit inside quotes (long narratives). */
function csvRecords(text: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === '"') inQuotes = !inQuotes;
    if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      if (cur.trim()) out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch === "\n" || ch === "\r" ? " " : ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

interface CsvLayout {
  headerRow: number;
  dateIdx: number;
  descIdxs: number[];
  creditIdx: number;
  debitIdx: number;
  amountIdx: number;
  balanceIdx: number;
  signIdx: number;
  stateIdx: number;
}

function layoutFromHeader(cells: string[], headerRow: number): CsvLayout | null {
  const headers = cells.map(normHeader);
  const dateIdx = headerIndex(headers, DATE_HEADERS);
  const creditIdx = headerIndex(headers, CREDIT_HEADERS);
  const debitIdx = headerIndex(headers, DEBIT_HEADERS);
  const amountIdx = headerIndex(headers, AMOUNT_HEADERS);
  // Every text column that looks like a description, so a reference in any of them is
  // seen. Bankline splits the narrative over "Narrative #1" ... "Narrative #5".
  const descIdxs = headers
    .map((h, i) => ({ h, i }))
    .filter(
      ({ h }) =>
        DESCRIPTION_EXACT.includes(h) ||
        /^narrative\s*#?\s*\d$/.test(h) ||
        /^(description|reference|details)\s*#?\s*\d$/.test(h) ||
        h === "counter party name" ||
        h === "payee name" ||
        h === "remitter name"
    )
    .map(({ i }) => i);
  if (dateIdx < 0 || descIdxs.length === 0 || (amountIdx < 0 && creditIdx < 0 && debitIdx < 0)) return null;
  return {
    headerRow,
    dateIdx,
    descIdxs,
    creditIdx,
    debitIdx,
    amountIdx,
    balanceIdx: headerIndex(headers, BALANCE_HEADERS),
    signIdx: headerIndex(headers, SIGN_HEADERS),
    stateIdx: headerIndex(headers, ["state", "status"]),
  };
}

/**
 * Headerless exports (HSBC: date, description, amount[, balance]). Accept only when
 * most of the first lines have a date in column 1 and a number in column 3.
 */
function layoutHeaderless(records: string[][]): CsvLayout | null {
  const sample = records.slice(0, 10);
  if (sample.length === 0) return null;
  const looksRight = sample.filter(
    (c) => c.length >= 3 && normalizeStatementDate(c[0] ?? "") && parseMoney(c[2]) != null && !parseMoney(c[1] ?? "x")
  );
  if (looksRight.length < Math.ceil(sample.length * 0.8)) return null;
  const hasBalance = sample.every((c) => c.length >= 4 && parseMoney(c[3]) != null);
  return {
    headerRow: -1,
    dateIdx: 0,
    descIdxs: [1],
    creditIdx: -1,
    debitIdx: -1,
    amountIdx: 2,
    balanceIdx: hasBalance ? 3 : -1,
    signIdx: -1,
    stateIdx: -1,
  };
}

/** Name the bank from its column headers, so staff can see the file was understood. */
function guessCsvFormat(headers: string[], headerless: boolean): string {
  if (headerless) return "HSBC-style CSV (no header row)";
  const h = headers.map(normHeader);
  const has = (x: string) => h.includes(x);
  if (h.some((x) => /^narrative\s*#?\s*1$/.test(x))) return "NatWest / RBS Bankline CSV";
  if (has("receipts") && has("payments")) return "Lloyds Commercial Banking CSV";
  if (has("transaction description") && has("debit amount") && has("credit amount")) return "Lloyds CSV";
  if (has("subcategory") && has("memo")) return "Barclays CSV";
  if (has("transaction type") && has("paid out") && has("paid in") && has("description")) return "Nationwide CSV";
  if (has("counter party") && (has("amount (gbp)") || has("spending category"))) return "Starling CSV";
  if (has("started date") && has("completed date")) return "Revolut CSV";
  if (has("emoji") || (has("money out") && has("category") && has("name"))) return "Monzo CSV";
  if (has("transaction id") && has("paid in") && has("paid out")) return "Tide CSV";
  return "CSV";
}

function cellsAt(cells: string[], idxs: number[]): string {
  return [...new Set(idxs.map((i) => (cells[i] ?? "").trim()).filter(Boolean))].join(" ");
}

export function parseStatementCsvDetailed(text: string): ParsedStatement {
  const lines = csvRecords(text.replace(/^﻿/, ""));
  if (lines.length === 0) throw new Error("The file is empty");

  // Banks such as Nationwide put account details above the real header row.
  let layout: CsvLayout | null = null;
  let delimiter = ",";
  for (let i = 0; i < Math.min(lines.length, 25) && !layout; i++) {
    const d = detectDelimiter(lines[i]!);
    const found = layoutFromHeader(splitCsvLine(lines[i]!, d), i);
    if (found) {
      layout = found;
      delimiter = d;
    }
  }
  let headerless = false;
  if (!layout) {
    delimiter = detectDelimiter(lines[0]!);
    layout = layoutHeaderless(lines.map((l) => splitCsvLine(l, delimiter)));
    headerless = Boolean(layout);
  }
  if (!layout) {
    throw new Error(
      "We couldn't read that file. A CSV needs a Date column, a Description (or Reference) column, and an Amount or Paid in / Paid out columns. OFX, MT940 and camt.053 files work too."
    );
  }

  const headers = layout.headerRow >= 0 ? splitCsvLine(lines[layout.headerRow]!, delimiter) : [];
  const rows: CsvStatementRow[] = [];
  for (let i = layout.headerRow + 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]!, delimiter);
    if (layout.stateIdx >= 0) {
      const state = (cells[layout.stateIdx] ?? "").trim().toLowerCase();
      if (state && !["completed", "complete", "booked", "posted", "settled", "cleared"].includes(state)) continue;
    }
    const date = normalizeStatementDate(cells[layout.dateIdx] ?? "");
    if (!date) continue;
    const description = squash(cellsAt(cells, layout.descIdxs));
    let amount: number | null;
    if (layout.creditIdx >= 0 || layout.debitIdx >= 0) {
      const paidIn = layout.creditIdx >= 0 ? parseMoney(cells[layout.creditIdx]) : null;
      const paidOut = layout.debitIdx >= 0 ? parseMoney(cells[layout.debitIdx]) : null;
      amount = paidIn ? Math.abs(paidIn) : paidOut ? -Math.abs(paidOut) : null;
      // Some exports also carry a signed Amount column and leave in/out blank.
      if (amount == null && layout.amountIdx >= 0) amount = parseMoney(cells[layout.amountIdx]);
    } else {
      amount = parseMoney(cells[layout.amountIdx]);
      if (amount != null && layout.signIdx >= 0) {
        const flag = (cells[layout.signIdx] ?? "").trim().toUpperCase();
        if (/^(D|DR|DB|DEBIT|DBIT)$/.test(flag)) amount = -Math.abs(amount);
        else if (/^(C|CR|CREDIT|CRDT)$/.test(flag)) amount = Math.abs(amount);
      }
    }
    if (amount == null || amount === 0) continue;
    const balance = layout.balanceIdx >= 0 ? parseMoney(cells[layout.balanceIdx]) : null;
    rows.push({ date, description, amount: round2(amount), balance });
  }
  return {
    rows,
    format: guessCsvFormat(headers, headerless),
    closingBalance: closingFromRows(rows),
  };
}

/** Running balance on the latest line (exports run newest first or oldest first). */
function closingFromRows(rows: CsvStatementRow[]): number | null {
  const withBalance = rows.filter((r) => r.balance != null);
  if (withBalance.length === 0) return null;
  const first = withBalance[0]!;
  const last = withBalance[withBalance.length - 1]!;
  if (first.date > last.date) return first.balance;
  return last.balance;
}

/** Backwards compatible: just the lines. */
export function parseStatementCsv(text: string): CsvStatementRow[] {
  return parseStatementCsvDetailed(text).rows;
}

// ---------------------------------------------------------------------------
// OFX / QFX (SGML or XML flavour)

function ofxTag(block: string, tag: string): string | null {
  const m = block.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, "i"));
  return m ? decodeEntities(m[1]!.trim()) : null;
}

export function parseOfx(text: string): ParsedStatement {
  const rows: CsvStatementRow[] = [];
  const blocks = text.split(/<STMTTRN>/i).slice(1);
  for (const raw of blocks) {
    const block = raw.split(/<\/STMTTRN>/i)[0]!;
    const date = normalizeStatementDate(ofxTag(block, "DTPOSTED") ?? ofxTag(block, "DTUSER") ?? "");
    const amount = parseMoney(ofxTag(block, "TRNAMT") ?? "");
    if (!date || amount == null || amount === 0) continue;
    const description = squash(
      [...new Set([ofxTag(block, "NAME"), ofxTag(block, "PAYEE"), ofxTag(block, "MEMO"), ofxTag(block, "REFNUM"), ofxTag(block, "CHECKNUM")].filter(Boolean))].join(" ")
    );
    rows.push({ date, description, amount: round2(amount), balance: null });
  }
  const ledger = text.match(/<LEDGERBAL>[\s\S]*?<BALAMT>([^<\r\n]+)/i);
  if (rows.length === 0) throw new Error("No transactions were found in that OFX file");
  return { rows, format: "OFX", closingBalance: ledger ? parseMoney(ledger[1]) : null };
}

// ---------------------------------------------------------------------------
// SWIFT MT940

/** Split MT940 into tags; a tag's value runs on until the next line starting ":NN:". */
function mt940Fields(text: string): { tag: string; value: string }[] {
  const out: { tag: string; value: string }[] = [];
  for (const line of text.replace(/\r/g, "").split("\n")) {
    const m = line.match(/^:(\d{2}[A-Z]?):(.*)$/);
    if (m) out.push({ tag: m[1]!, value: m[2]! });
    else if (out.length && line.trim() && !/^-\}?$/.test(line.trim()) && !/^\{/.test(line.trim())) {
      out[out.length - 1]!.value += `\n${line}`;
    }
  }
  return out;
}

export function parseMt940(text: string): ParsedStatement {
  const rows: CsvStatementRow[] = [];
  let closingBalance: number | null = null;
  const fields = mt940Fields(text);
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i]!;
    if (f.tag === "62F" || f.tag === "62M") {
      // C240201GBP1234,56
      const m = f.value.match(/^([CD])(\d{6})[A-Z]{3}([\d,]+)/);
      if (m) closingBalance = (m[1] === "D" ? -1 : 1) * Number(m[3]!.replace(",", "."));
      continue;
    }
    if (f.tag !== "61") continue;
    // YYMMDD[MMDD](C|D|RC|RD)[funds code]amount,dd N...  //bank ref \n supplementary
    const m = f.value.match(/^(\d{2})(\d{2})(\d{2})(?:\d{4})?(RC|RD|C|D)[A-Z]?([\d]+,\d{0,2})([\s\S]*)$/);
    if (!m) continue;
    const date = `20${m[1]}-${m[2]}-${m[3]}`;
    const sign = m[4] === "D" || m[4] === "RC" ? -1 : 1;
    const amount = sign * Number(m[5]!.replace(",", "."));
    const rest = m[6]!;
    // Transaction type code + customer reference, then //bank reference, then supplementary.
    const refPart = rest.replace(/^[A-Z][A-Z0-9]{3}/, "").split("\n");
    const custRef = (refPart[0] ?? "").split("//")[0]!.replace(/^NONREF$/i, "");
    const supplementary = refPart.slice(1).join(" ");
    const next = fields[i + 1];
    const info = next?.tag === "86" ? next.value.replace(/\n/g, " ") : "";
    const description = squash(
      [info.replace(/\?\d{2}/g, " "), supplementary, custRef].filter(Boolean).join(" ")
    );
    if (amount === 0) continue;
    rows.push({ date, description, amount: round2(amount), balance: null });
  }
  if (rows.length === 0) throw new Error("No transactions were found in that MT940 file");
  return { rows, format: "SWIFT MT940", closingBalance };
}

// ---------------------------------------------------------------------------
// ISO 20022 camt.053 / camt.052

function xmlFirst(block: string, path: string[]): string | null {
  let cur = block;
  for (const tag of path) {
    const m = cur.match(new RegExp(`<(?:\\w+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${tag}>`));
    if (!m) return null;
    cur = m[1]!;
  }
  return decodeEntities(cur.trim());
}

function xmlAll(block: string, tag: string): string[] {
  const re = new RegExp(`<(?:\\w+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${tag}>`, "g");
  return [...block.matchAll(re)].map((m) => decodeEntities(m[1]!.replace(/<[^>]+>/g, " ").trim()));
}

export function parseCamt(text: string): ParsedStatement {
  const rows: CsvStatementRow[] = [];
  const entries = [...text.matchAll(/<(?:\w+:)?Ntry>([\s\S]*?)<\/(?:\w+:)?Ntry>/g)].map((m) => m[1]!);
  for (const e of entries) {
    const status = xmlFirst(e, ["Sts", "Cd"]) ?? xmlFirst(e, ["Sts"]);
    if (status && !/^(BOOK|BOOKED)$/i.test(status)) continue;
    const amt = e.match(/<(?:\w+:)?Amt[^>]*>([\d.]+)<\/(?:\w+:)?Amt>/);
    const ind = xmlFirst(e, ["CdtDbtInd"]);
    if (!amt || !ind) continue;
    const date =
      normalizeStatementDate(xmlFirst(e, ["BookgDt", "Dt"]) ?? xmlFirst(e, ["BookgDt", "DtTm"]) ?? "") ??
      normalizeStatementDate(xmlFirst(e, ["ValDt", "Dt"]) ?? "");
    if (!date) continue;
    const amount = (ind === "DBIT" ? -1 : 1) * Number(amt[1]);
    const description = squash(
      [
        ...new Set(
          [
            ...xmlAll(e, "Nm"),
            ...xmlAll(e, "Ustrd"),
            ...xmlAll(e, "Ref"),
            ...xmlAll(e, "EndToEndId").filter((x) => !/^NOTPROVIDED$/i.test(x)),
            ...xmlAll(e, "AddtlTxInf"),
            ...xmlAll(e, "AddtlNtryInf"),
          ].filter(Boolean)
        ),
      ].join(" ")
    );
    if (amount === 0) continue;
    rows.push({ date, description, amount: round2(amount), balance: null });
  }
  if (rows.length === 0) throw new Error("No booked transactions were found in that camt file");
  let closingBalance: number | null = null;
  for (const bal of text.matchAll(/<(?:\w+:)?Bal>([\s\S]*?)<\/(?:\w+:)?Bal>/g)) {
    const code = xmlFirst(bal[1]!, ["Tp", "CdOrPrtry", "Cd"]);
    if (code === "CLBD") {
      const a = bal[1]!.match(/<(?:\w+:)?Amt[^>]*>([\d.]+)</);
      const ind = xmlFirst(bal[1]!, ["CdtDbtInd"]);
      if (a) closingBalance = (ind === "DBIT" ? -1 : 1) * Number(a[1]);
    }
  }
  return { rows, format: "ISO 20022 camt XML", closingBalance };
}

// ---------------------------------------------------------------------------
// Santander "Text file" download:
//   Date: 01/02/2024
//   Description: FASTER PAYMENTS RECEIPT REF ROL-AB12 FROM J SMITH
//   Amount: 750.00 GBP
//   Balance: 1234.56 GBP

export function parseSantanderText(text: string): ParsedStatement {
  const rows: CsvStatementRow[] = [];
  const blocks = text.replace(/\r/g, "").split(/\n(?=Date:)/);
  for (const b of blocks) {
    const get = (k: string) => b.match(new RegExp(`^${k}:\\s*(.*)$`, "im"))?.[1]?.trim() ?? "";
    const date = normalizeStatementDate(get("Date"));
    const amount = parseMoney(get("Amount").replace(/[A-Z]{3}$/, ""));
    if (!date || amount == null || amount === 0) continue;
    const balance = parseMoney(get("Balance").replace(/[A-Z]{3}$/, ""));
    rows.push({ date, description: squash(get("Description")), amount: round2(amount), balance });
  }
  if (rows.length === 0) throw new Error("No transactions were found in that text file");
  return { rows, format: "Santander text file", closingBalance: closingFromRows(rows) };
}
