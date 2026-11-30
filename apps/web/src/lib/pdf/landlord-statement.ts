import { buildStyledPdf, type PdfBlock } from "./simple-pdf";
import { getTenant } from "@repo/config/server";
import { formatStatementIssuedAt, formatStatementMoney } from "@/lib/finance/statement-format";

export interface LandlordStatementWorkLine {
  dated: string;
  address: string;
  summary: string;
  amount: number;
}

export interface LandlordStatementPropertyTotals {
  id: string | null;
  address: string;
  rent: number;
  fees: number;
  costs: number;
  adjustments: number;
  /** Moved into (negative) or out of (positive) the landlord's refurb fund. */
  fund?: number;
  /** Work the agency paid up front (positive). */
  advance?: number;
  /** Repaid to the agency from rent (negative). */
  repaid?: number;
  net: number;
  count?: number;
  works: LandlordStatementWorkLine[];
}

export interface LandlordStatementTotals {
  rent?: number;
  fees?: number;
  costs?: number;
  adjustments?: number;
  fund?: number;
  advance?: number;
  repaid?: number;
  /** Still owed to the agency at the end of the period for work it paid up front. Not included in net. */
  owedToAgency?: number;
  net?: number;
  count?: number;
  works?: LandlordStatementWorkLine[];
  properties?: LandlordStatementPropertyTotals[];
  /** Rent tenants paid ahead, held in the client account for them. Not included in net. */
  heldForTenants?: number;
}

export interface LandlordStatementPdfInput {
  landlordName: string;
  periodFrom: string;
  periodTo: string;
  totals: LandlordStatementTotals;
  issuedAt?: Date | string | null;
  agencyName?: string;
  /** Set for an individual property statement; omitted on the overall client statement. */
  propertyAddress?: string | null;
}

function row(
  label: string,
  value: number | undefined,
  opts?: { bold?: boolean; indent?: boolean; abs?: boolean }
): PdfBlock {
  return {
    kind: "row",
    label,
    value: formatStatementMoney(value, { abs: opts?.abs }),
    bold: opts?.bold,
    indent: opts?.indent,
  };
}

export function renderLandlordStatementPdf(input: LandlordStatementPdfInput): Uint8Array {
  const { site: siteContent, name: tenantName } = getTenant();
  const address = siteContent.contact.address;
  const agency =
    input.agencyName ?? address?.line1 ?? tenantName;
  const totals = input.totals ?? {};
  const properties = totals.properties ?? [];
  const contactLine = [
    siteContent.contact.phone ? `Tel ${siteContent.contact.phone}` : null,
    siteContent.contact.email,
  ]
    .filter(Boolean)
    .join("  ·  ");
  const blocks: PdfBlock[] = [
    { kind: "title", text: input.propertyAddress ? "Property statement" : "Landlord statement" },
    { kind: "text", text: agency, bold: true },
    ...(address
      ? ([
          {
            kind: "text" as const,
            text: `${address.line2}, ${address.city} ${address.postcode}`,
          },
        ] as PdfBlock[])
      : []),
    { kind: "text", text: contactLine },
    { kind: "rule" },
    { kind: "text", text: input.landlordName || "—", bold: true },
    ...(input.propertyAddress
      ? ([{ kind: "text" as const, text: input.propertyAddress, bold: true }] as PdfBlock[])
      : []),
    { kind: "text", text: `Period ${input.periodFrom} to ${input.periodTo}` },
    { kind: "text", text: `Issued ${formatStatementIssuedAt(input.issuedAt)}` },
    { kind: "spacer" },
    { kind: "heading", text: input.propertyAddress ? "Property summary" : "Portfolio summary" },
    row("Rent received", totals.rent),
    row("Management fees", totals.fees),
    row("Maintenance / costs", totals.costs),
    row("Adjustments", totals.adjustments),
    ...(totals.fund ? [row("Refurb fund (held for you)", totals.fund)] : []),
    ...(totals.advance ? [row("Work paid up front by the agency", totals.advance)] : []),
    ...(totals.repaid ? [row("Repaid to the agency from rent", totals.repaid)] : []),
    { kind: "rule" },
    row("Net due to landlord", totals.net, { bold: true }),
  ];

  for (const property of properties) {
    blocks.push({ kind: "spacer" });
    blocks.push({ kind: "heading", text: property.address || "Property" });
    blocks.push(row("Rent received", property.rent));
    blocks.push(row("Management fee", property.fees));
    if (property.works.length) {
      blocks.push({ kind: "text", text: "Works", bold: true });
      for (const work of property.works) {
        blocks.push(
          row(`${work.dated}  ${work.summary}`, work.amount, { indent: true, abs: true })
        );
      }
    }
    if (property.adjustments) blocks.push(row("Adjustments", property.adjustments));
    if (property.fund) blocks.push(row("Refurb fund (held for you)", property.fund));
    if (property.advance) blocks.push(row("Work paid up front by the agency", property.advance));
    if (property.repaid) blocks.push(row("Repaid to the agency from rent", property.repaid));
    blocks.push({ kind: "rule" });
    blocks.push(row("Property net", property.net, { bold: true }));
  }

  if (!properties.length && totals.works?.length) {
    blocks.push({ kind: "spacer" });
    blocks.push({ kind: "heading", text: "Works" });
    for (const work of totals.works) {
      const label = [work.dated, work.address, work.summary].filter(Boolean).join("  ");
      blocks.push(row(label, work.amount, { abs: true }));
    }
  }

  blocks.push({ kind: "spacer" });
  blocks.push({ kind: "rule" });
  blocks.push(row("Total net due to landlord", totals.net, { bold: true }));
  if (totals.heldForTenants && totals.heldForTenants > 0) {
    blocks.push({ kind: "spacer" });
    blocks.push(row("Rent paid in advance, held for tenants", totals.heldForTenants));
    blocks.push({
      kind: "text",
      text: "Not included above. It is passed to you when the rent it covers falls due.",
    });
  }
  if (totals.owedToAgency && totals.owedToAgency > 0) {
    blocks.push({ kind: "spacer" });
    blocks.push(row("Still owed to the agency for work paid up front", totals.owedToAgency));
    blocks.push({
      kind: "text",
      text: "Repaid from your rent as agreed. No interest or fees are charged.",
    });
  }
  blocks.push({ kind: "spacer" });
  blocks.push({
    kind: "text",
    text: "This statement is generated from the landlord ledger for the dates above.",
  });
  blocks.push({
    kind: "text",
    text: "Positive net is owed to the landlord; negative means the landlord owes the agency.",
  });

  return buildStyledPdf(blocks);
}

export function parseStatementUploadFilename(
  filename: string
): { from: string; to: string } | null {
  const base = filename.split("/").pop() ?? filename;
  const match = base.match(/^statement-(\d{4}-\d{2}-\d{2})-(\d{4}-\d{2}-\d{2})/i);
  if (!match) return null;
  return { from: match[1], to: match[2] };
}

function filenameSlug(value: string, max = 60): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max);
}

export function statementDownloadFilename(
  landlordName: string,
  periodFrom: string,
  periodTo: string,
  propertyAddress?: string | null
): string {
  const safe = filenameSlug(landlordName) || "landlord";
  const property = propertyAddress ? filenameSlug(propertyAddress) : "";
  return property
    ? `statement-${safe}-${property}-${periodFrom}-${periodTo}.pdf`
    : `statement-${safe}-${periodFrom}-${periodTo}.pdf`;
}

/** Address of an individual property statement, read from its stored totals. */
export function statementPropertyAddress(statement: {
  propertyId?: string | null;
  totals: unknown;
}): string | null {
  if (!statement.propertyId) return null;
  const totals = (statement.totals ?? {}) as LandlordStatementTotals;
  return totals.properties?.[0]?.address || "Property";
}

export function contentDispositionAttachment(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7E]+/g, "_").replace(/"/g, "'");
  const encoded = encodeURIComponent(filename).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export function statementDownloadPath(statementId: string): string {
  return `/api/statements/${statementId}/download`;
}
