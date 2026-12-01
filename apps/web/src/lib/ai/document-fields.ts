import { z } from "zod";

/**
 * What the AI may read from a document, and the checks on its answer. Pure, so
 * it can be tested without calling a model. Nothing read here is saved until a
 * person checks it and presses save.
 */

export const CERTIFICATE_TYPES = [
  "gas_safety",
  "eicr",
  "epc",
  "smoke_co",
  "hmo_licence",
  "selective_licence",
  "additional_licence",
  "other",
] as const;

/** Types that hold personal ID. Never sent to AI, whatever the file looks like. */
const NEVER_READ_TYPES = new Set(["right_to_rent", "id", "id_document", "passport", "visa", "share_code", "proof_of_id"]);

const ID_FILENAME = /\b(passport|driving[\s_-]?licen[cs]e|brp|residence[\s_-]?permit|share[\s_-]?code|right[\s_-]?to[\s_-]?rent|visa|national[\s_-]?id|id[\s_-]?card)\b/i;

export const READABLE_MEDIA_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
export const MAX_READ_BYTES = 8 * 1024 * 1024;

export function mediaTypeFor(filename: string | null | undefined, given?: string | null): string | null {
  const g = (given ?? "").toLowerCase();
  if ((READABLE_MEDIA_TYPES as readonly string[]).includes(g)) return g;
  const ext = (filename ?? "").split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "application/pdf";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return null;
}

/** Why a file must not go to AI, or null when it may. */
export function refuseToRead(opts: { type?: string | null; filename?: string | null }): string | null {
  if (opts.type && NEVER_READ_TYPES.has(opts.type)) {
    return "ID and Right to Rent documents are never read by AI. Fill these in by hand.";
  }
  if (opts.filename && ID_FILENAME.test(opts.filename.replace(/[_.-]/g, " "))) {
    return "This looks like an ID document, so it wasn't sent to AI. Fill it in by hand.";
  }
  return null;
}

const isoDate = z
  .string()
  .nullable()
  .describe("Date as YYYY-MM-DD, or null if it isn't on the document");

export const certificateSchema = z.object({
  document_type: z
    .enum([...CERTIFICATE_TYPES, "id_document", "not_a_certificate"])
    .describe(
      "gas_safety = Landlord Gas Safety Record (CP12). eicr = Electrical Installation Condition Report. epc = Energy Performance Certificate. smoke_co = smoke and carbon monoxide alarm check. Licences from the council. id_document = passport, driving licence, visa, residence permit or anything showing a person's ID. not_a_certificate = anything else."
    ),
  issued_on: isoDate.describe("Date the inspection or certificate was done"),
  expires_on: isoDate.describe("Next inspection due, valid until, or expiry date if printed"),
  reference: z.string().nullable().describe("Certificate, report or licence number"),
  engineer: z.string().nullable().describe("Engineer, assessor or company name"),
  registration: z.string().nullable().describe("Gas Safe, NICEIC/NAPIT or assessor registration number"),
  result: z
    .enum(["pass", "fail", "unknown"])
    .describe("pass = satisfactory / safe / no C1 or C2 codes. fail = unsatisfactory, unsafe appliance, C1/C2/FI codes. unknown if not stated."),
  rating: z.string().nullable().describe("EPC energy rating letter, e.g. C"),
  property_address: z.string().nullable(),
  problems: z.string().nullable().describe("Short note of any defects or unsafe items, otherwise null"),
});
export type CertificateRead = z.infer<typeof certificateSchema>;

export const contractorDocSchema = z.object({
  kind: z.enum(["quote", "invoice", "other"]),
  supplier: z.string().nullable().describe("Business that issued it"),
  number: z.string().nullable().describe("Invoice or quote number"),
  date: isoDate,
  net: z.number().nullable().describe("Total before VAT in pounds"),
  vat: z.number().nullable().describe("VAT in pounds, 0 if not VAT registered"),
  total: z.number().nullable().describe("Total to pay in pounds, including VAT"),
  description: z.string().nullable().describe("One line on the work, under 120 characters"),
});
export type ContractorDocRead = z.infer<typeof contractorDocSchema>;

function validDate(s: string | null | undefined): string | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s;
}

function addMonths(iso: string, months: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  // Valid up to the day before the anniversary.
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** How long each certificate lasts when the document doesn't print an expiry. */
const VALID_MONTHS: Record<string, number> = { gas_safety: 12, eicr: 60, epc: 120 };

export interface CertificateSuggestion {
  type: string | null;
  issuedAt: string | null;
  expiresAt: string | null;
  /** True when the expiry was worked out from the issue date, not read. */
  expiryWorkedOut: boolean;
  reference: string | null;
  engineer: string | null;
  result: "pass" | "fail" | "unknown";
  rating: string | null;
  problems: string | null;
  propertyAddress: string | null;
  warnings: string[];
}

/** Turn the model's answer into form values, with plain warnings for anything odd. */
export function certificateSuggestion(read: CertificateRead, now = new Date()): CertificateSuggestion | { refused: string } {
  if (read.document_type === "id_document") {
    return { refused: "This looks like an ID document. Nothing was kept. Fill it in by hand." };
  }
  const type = read.document_type === "not_a_certificate" ? null : read.document_type;
  const issuedAt = validDate(read.issued_on);
  let expiresAt = validDate(read.expires_on);
  let expiryWorkedOut = false;
  if (!expiresAt && issuedAt && type && VALID_MONTHS[type]) {
    expiresAt = addMonths(issuedAt, VALID_MONTHS[type]);
    expiryWorkedOut = true;
  }
  const warnings: string[] = [];
  if (!type) warnings.push("This doesn't look like a certificate. Check the type.");
  if (read.result === "fail") warnings.push("The document says it is unsatisfactory or unsafe. Check it and arrange remedial work.");
  if (expiresAt && expiresAt < now.toISOString().slice(0, 10)) warnings.push("This certificate has already expired.");
  if (issuedAt && issuedAt > now.toISOString().slice(0, 10)) warnings.push("The issue date is in the future. Check it.");
  if (expiresAt && issuedAt && expiresAt <= issuedAt) {
    warnings.push("The expiry is before the issue date. Check both dates.");
  }
  if (!expiresAt) warnings.push("No expiry date found. Add it by hand.");
  const registration = read.registration?.trim();
  const engineer = [read.engineer?.trim(), registration ? `reg ${registration}` : null].filter(Boolean).join(", ") || null;
  return {
    type,
    issuedAt,
    expiresAt,
    expiryWorkedOut,
    reference: read.reference?.trim() || null,
    engineer,
    result: read.result,
    rating: read.rating?.trim().toUpperCase().slice(0, 2) || null,
    problems: read.problems?.trim() || null,
    propertyAddress: read.property_address?.trim() || null,
    warnings,
  };
}

function pounds(n: number | null | undefined): number | null {
  if (n == null || !Number.isFinite(n) || n < 0 || n > 1_000_000) return null;
  return Math.round(n * 100) / 100;
}

export interface ContractorDocSuggestion {
  kind: "quote" | "invoice" | "other";
  supplier: string | null;
  number: string | null;
  date: string | null;
  net: number | null;
  vat: number | null;
  total: number | null;
  description: string | null;
  warnings: string[];
}

/** Fill in a missing total, net or VAT from the other two, and flag sums that don't add up. */
export function contractorDocSuggestion(read: ContractorDocRead): ContractorDocSuggestion {
  let net = pounds(read.net);
  let vat = pounds(read.vat);
  let total = pounds(read.total);
  if (total == null && net != null) total = Math.round((net + (vat ?? 0)) * 100) / 100;
  if (net == null && total != null && vat != null) net = Math.round((total - vat) * 100) / 100;
  if (vat == null && total != null && net != null) vat = Math.round((total - net) * 100) / 100;
  const warnings: string[] = [];
  if (total == null) warnings.push("No total found. Check the document.");
  if (net != null && vat != null && total != null && Math.abs(net + vat - total) > 0.02) {
    warnings.push("The net, VAT and total don't add up. Check the document.");
  }
  if (read.kind === "other") warnings.push("This doesn't look like a quote or invoice.");
  return {
    kind: read.kind,
    supplier: read.supplier?.trim() || null,
    number: read.number?.trim() || null,
    date: validDate(read.date),
    net,
    vat,
    total,
    description: read.description?.trim().slice(0, 160) || null,
    warnings,
  };
}
