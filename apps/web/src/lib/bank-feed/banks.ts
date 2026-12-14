/**
 * Banks an agency can pick for its client account, with where each one keeps its
 * transaction download. Plain data: safe to import from client code.
 * Menu names drift, so steps stay short and say what to look for.
 */

export interface BankChoice {
  id: string;
  name: string;
  /** Card colour, roughly the bank's own. */
  colour: string;
  /** Steps to get the file, in the bank's words where we know them. */
  steps: string[];
  /** Which file type to choose in the bank's export menu. */
  fileType: string;
  /**
   * Formats (as statement-parse names them) that this bank's files come out as.
   * Unset = we can't tell from the file, so no "wrong bank?" warning.
   */
  formats?: RegExp;
  /** Shown when the bank won't normally take client money. */
  note?: string;
}

const LAST_WEEK = "Pick the client account and a date range. The last 7 days is fine: anything already imported is skipped.";

export const BANKS: BankChoice[] = [
  {
    id: "natwest-bankline",
    name: "NatWest / RBS (Bankline)",
    colour: "#5a287d",
    steps: ["Log in to Bankline.", "Go to Information, then Transaction search.", LAST_WEEK, "Choose Export and pick CSV.", "Upload the file here, or email it in."],
    fileType: "CSV (or SWIFT MT940)",
    formats: /Bankline|MT940|camt/i,
  },
  {
    id: "natwest-online",
    name: "NatWest / RBS / Ulster (online banking)",
    colour: "#5a287d",
    steps: ["Log in to online banking.", "Open the client account and choose Statements.", "Choose Download transactions.", LAST_WEEK, "Pick CSV, then upload it here."],
    fileType: "CSV",
  },
  {
    id: "lloyds-cbo",
    name: "Lloyds / Bank of Scotland (Commercial Banking)",
    colour: "#006a4d",
    steps: ["Log in to Commercial Banking Online.", "Go to Accounts, then Transaction download (or Export).", LAST_WEEK, "Pick CSV (or MT940), then upload it here."],
    fileType: "CSV (or MT940)",
    formats: /Lloyds|MT940|camt/i,
  },
  {
    id: "lloyds-business",
    name: "Lloyds / Bank of Scotland (business internet banking)",
    colour: "#006a4d",
    steps: ["Log in to business internet banking.", "Open the client account and choose View statement.", "Choose Export.", LAST_WEEK, "Pick Internet banking text/CSV, then upload it here."],
    fileType: "CSV",
    formats: /Lloyds/i,
  },
  {
    id: "barclays",
    name: "Barclays",
    colour: "#00395d",
    steps: ["Log in to Barclays online banking (or iPortal).", "Open the client account.", "Choose Export transactions.", LAST_WEEK, "Pick CSV (or Microsoft Money OFX), then upload it here."],
    fileType: "CSV or OFX",
    formats: /Barclays|OFX|MT940|camt/i,
  },
  {
    id: "hsbc",
    name: "HSBC",
    colour: "#db0011",
    steps: ["Log in to HSBC business internet banking (or HSBCnet).", "Open the client account.", "Choose Download transactions.", LAST_WEEK, "Pick CSV, then upload it here. HSBC files have no header row; that's fine."],
    fileType: "CSV",
    formats: /HSBC|no header|OFX|MT940|camt/i,
  },
  {
    id: "santander",
    name: "Santander",
    colour: "#ec0000",
    steps: ["Log in to Santander business banking.", "Open the client account.", "Choose Download transactions.", LAST_WEEK, "Pick Text file (TXT) or Microsoft Money (OFX), then upload it here."],
    fileType: "Text file (TXT) or OFX",
    formats: /Santander|OFX/i,
  },
  {
    id: "nationwide",
    name: "Nationwide",
    colour: "#1d2d6a",
    steps: ["Log in to Nationwide internet banking.", "Open the account and choose View statement.", "Choose Download transactions.", LAST_WEEK, "Pick CSV, then upload it here."],
    fileType: "CSV",
    formats: /Nationwide/i,
  },
  {
    id: "metro",
    name: "Metro Bank",
    colour: "#d6002a",
    steps: ["Log in to Metro Bank business online banking.", "Open the client account's transactions.", LAST_WEEK, "Choose Export or Download and pick CSV, then upload it here."],
    fileType: "CSV",
  },
  {
    id: "allica",
    name: "Allica Bank",
    colour: "#0b2341",
    steps: ["Log in to Allica online banking.", "Open the client account's transactions.", LAST_WEEK, "Choose Export and pick CSV, then upload it here."],
    fileType: "CSV",
  },
  {
    id: "unity",
    name: "Unity Trust Bank",
    colour: "#3a6e2f",
    steps: ["Log in to Unity Trust internet banking.", "Open the client account's statement.", LAST_WEEK, "Choose Export and pick CSV, then upload it here."],
    fileType: "CSV",
  },
  {
    id: "starling",
    name: "Starling",
    colour: "#6935d3",
    steps: ["In the Starling app or web banking, open the account.", "Choose Statements, then Export transactions.", LAST_WEEK, "Pick CSV, then upload it here."],
    fileType: "CSV",
    formats: /Starling/i,
    note: "Starling business accounts can't normally hold client money, so this is usually your office account.",
  },
  {
    id: "tide",
    name: "Tide",
    colour: "#1929d6",
    steps: ["In Tide web banking, open Transactions.", LAST_WEEK, "Choose Export and pick CSV, then upload it here."],
    fileType: "CSV",
    formats: /Tide/i,
  },
  {
    id: "monzo",
    name: "Monzo Business",
    colour: "#14233c",
    steps: ["In the Monzo app, open the account and choose Statements / Export.", LAST_WEEK, "Pick CSV, then upload it here."],
    fileType: "CSV",
    formats: /Monzo/i,
    note: "Monzo Business can't be used as a client account, so this is usually your office account.",
  },
  {
    id: "revolut",
    name: "Revolut Business",
    colour: "#191c1f",
    steps: ["In Revolut Business, open the account and choose Statement.", LAST_WEEK, "Pick CSV (Excel), then upload it here."],
    fileType: "CSV",
    formats: /Revolut/i,
    note: "Revolut Business can't hold client money, so this is usually your office account.",
  },
  {
    id: "other",
    name: "Another bank",
    colour: "#334155",
    steps: ["Log in to your online banking and open the client account's transactions.", LAST_WEEK, "Look for Export or Download and pick CSV (or OFX / MT940 if offered), then upload it here."],
    fileType: "CSV, OFX or MT940",
  },
];

export function findBank(id: string | null | undefined): BankChoice | null {
  return BANKS.find((b) => b.id === id) ?? null;
}

/**
 * True when the file we read looks like it came from a different bank. Generic
 * formats (plain CSV, OFX, MT940) never trigger it unless the bank says they can't.
 */
export function looksLikeOtherBank(bank: BankChoice | null, format: string | null | undefined): boolean {
  if (!bank?.formats || !format) return false;
  const bankSpecific = /Bankline|Lloyds|Barclays|HSBC|Santander|Nationwide|Starling|Revolut|Monzo|Tide/i.test(format);
  return bankSpecific && !bank.formats.test(format);
}
