/**
 * The agency's own fee income as sales invoices, in the column layout Xero and
 * QuickBooks Online expect for an invoice CSV import. One invoice per fee line;
 * fees are already taken from rent, so mark them paid after importing.
 * No database here so the layout can be tested on its own.
 */

export type AccountingFormat = "xero" | "quickbooks";

export interface FeeLine {
  id: string;
  date: string; // YYYY-MM-DD
  landlord: string;
  property: string;
  kind: "management_fee" | "letting_fee";
  memo: string;
  net: number;
  vat: number;
}

const KIND_LABEL: Record<FeeLine["kind"], string> = {
  management_fee: "Management fee",
  letting_fee: "Letting fee",
};

/** 2026-11-30 -> 30/11/2026 (UK date order, which both import screens take). */
export function ukDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export function invoiceNumber(line: FeeLine): string {
  return `LF-${line.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

function description(line: FeeLine): string {
  return [KIND_LABEL[line.kind], line.property, line.memo].filter(Boolean).join(" · ");
}

/** Gross fees net of VAT: when the ledger has no split, the whole fee is treated as net with no VAT. */
export function feeLinesToRows(lines: FeeLine[], format: AccountingFormat, account: string): unknown[][] {
  if (format === "xero") {
    const rows: unknown[][] = [
      ["*ContactName", "*InvoiceNumber", "Reference", "*InvoiceDate", "*DueDate", "*Description", "*Quantity", "*UnitAmount", "*AccountCode", "*TaxType", "TaxAmount", "Currency"],
    ];
    for (const l of lines) {
      rows.push([
        l.landlord,
        invoiceNumber(l),
        l.property,
        ukDate(l.date),
        ukDate(l.date),
        description(l),
        1,
        l.net.toFixed(2),
        account || "200",
        l.vat > 0 ? "20% (VAT on Income)" : "No VAT",
        l.vat.toFixed(2),
        "GBP",
      ]);
    }
    return rows;
  }
  const rows: unknown[][] = [
    ["InvoiceNo", "Customer", "InvoiceDate", "DueDate", "Memo", "Item(Product/Service)", "ItemDescription", "ItemQuantity", "ItemRate", "ItemAmount", "ItemTaxCode", "ItemTaxAmount"],
  ];
  for (const l of lines) {
    rows.push([
      invoiceNumber(l),
      l.landlord,
      ukDate(l.date),
      ukDate(l.date),
      l.property,
      account || KIND_LABEL[l.kind],
      description(l),
      1,
      l.net.toFixed(2),
      l.net.toFixed(2),
      l.vat > 0 ? "20.0% S" : "No VAT",
      l.vat.toFixed(2),
    ]);
  }
  return rows;
}
