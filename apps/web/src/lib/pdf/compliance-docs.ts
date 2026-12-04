import { buildStyledPdf, paragraphBlocks, type PdfBlock, type PdfImage } from "./simple-pdf";
import { getTenant } from "@repo/config/server";
import {
  ALARM_LABELS,
  CLEANLINESS_LABELS,
  FLAG_LABELS,
  RESPONSIBLE_LABELS,
  flaggedItems,
  parseInspectionReport,
} from "@/lib/inspections/report";
import { withMarked } from "./inspection-photos";
import { parseSignoff, signoffLabel, signoffStatus } from "@/lib/inspections/signoff";
import { compareReports } from "@/lib/inspections/compare";
import { contentDispositionAttachment } from "./landlord-statement";

export { contentDispositionAttachment };

function typeLabel(type: string): string {
  return type.replaceAll("_", " ");
}

export function renderInspectionPdf(input: {
  type: string;
  propertyAddress: string;
  scheduledAt?: Date | string | null;
  completedAt?: Date | string | null;
  summary?: string | null;
  notes?: string | null;
  meta: unknown;
  compare?: { type: string; completedAt?: Date | string | null; meta: unknown } | null;
  /** Photos already fetched and decoded, keyed by URL. Missing URLs are counted, not drawn. */
  photos?: Map<string, PdfImage>;
}): Uint8Array {
  const { site: siteContent, name: tenantName } = getTenant();
  const agencyLabel = siteContent.contact.address?.line1 ?? tenantName;
  const report = parseInspectionReport(input.meta);
  let missingPhotos = 0;
  const pushPhotos = (urls: string[]) => {
    const images = urls.flatMap((url) => {
      const img = input.photos?.get(url);
      if (!img) missingPhotos++;
      return img ? [img] : [];
    });
    if (images.length) blocks.push({ kind: "images", images });
  };
  const compareReport = input.compare ? parseInspectionReport(input.compare.meta) : null;
  const blocks: PdfBlock[] = [
    { kind: "title", text: `${typeLabel(input.type)} inspection` },
    { kind: "text", text: agencyLabel, bold: true },
    { kind: "text", text: input.propertyAddress, bold: true },
    {
      kind: "text",
      text: `Scheduled ${formatWhen(input.scheduledAt)}  ·  Completed ${formatWhen(input.completedAt)}`,
    },
    { kind: "rule" },
  ];
  if (input.summary) {
    blocks.push({ kind: "heading", text: "Summary" });
    blocks.push({ kind: "text", text: input.summary });
  }
  if (input.notes) {
    blocks.push({ kind: "text", text: `Notes: ${input.notes}` });
  }

  const issues = flaggedItems(report).filter((f) => f.flag.type !== "note");
  if (issues.length) {
    blocks.push({ kind: "heading", text: `Issues found (${issues.length})` });
    for (const { roomName, el, flag } of issues) {
      blocks.push({
        kind: "row",
        label: `${roomName}: ${el.name}${el.notes ? ` — ${el.notes}` : ""}`,
        value: `${FLAG_LABELS[flag.type]} · ${RESPONSIBLE_LABELS[flag.responsible]}${flag.ticketId ? " · repair raised" : ""}`,
      });
    }
    blocks.push({ kind: "rule" });
  }

  if (input.compare) {
    const diff = compareReports(input.compare.meta, input.meta);
    blocks.push({ kind: "heading", text: `Changes since ${typeLabel(input.compare.type)}` });
    if (!diff.worse.length && !diff.added.length && !diff.better.length) {
      blocks.push({ kind: "text", text: `No changes in condition across ${diff.unchanged} item(s).` });
    }
    for (const c of diff.worse) {
      blocks.push({
        kind: "row",
        label: `${c.room}: ${c.element}${c.afterNotes ? ` — ${c.afterNotes}` : ""}`,
        value: `${c.after} (was ${c.before ?? "—"})`,
      });
    }
    for (const c of diff.added) {
      blocks.push({ kind: "row", label: `${c.room}: ${c.element} (new)${c.afterNotes ? ` — ${c.afterNotes}` : ""}`, value: c.after });
    }
    if (diff.better.length) {
      blocks.push({ kind: "text", text: `${diff.better.length} item(s) in better condition than at check-in.` });
    }
    blocks.push({ kind: "rule" });
  }

  blocks.push({ kind: "heading", text: "Meters" });
  for (const meter of report.meters) {
    const prev = compareReport?.meters.find((m) => m.type === meter.type);
    const value = prev?.reading
      ? `${meter.reading || "—"} (was ${prev.reading})`
      : meter.reading || "—";
    blocks.push({ kind: "row", label: meter.type, value });
    if (meter.photoUrl) pushPhotos([meter.photoUrl]);
  }

  if (report.keys.length) {
    blocks.push({ kind: "heading", text: "Keys" });
    for (const k of report.keys) {
      blocks.push({ kind: "row", label: k.name || "Key", value: `${k.count}${k.notes ? ` — ${k.notes}` : ""}` });
    }
  }
  if (report.alarms.length) {
    blocks.push({ kind: "heading", text: "Smoke and CO alarms" });
    for (const a of report.alarms) {
      const when = a.testedAt ? ` (tested ${formatWhen(a.testedAt)})` : "";
      blocks.push({
        kind: "row",
        label: `${ALARM_LABELS[a.type]}${a.location ? `, ${a.location}` : ""}`,
        value: a.result === "working" ? `Working${when}` : a.result === "not_working" ? `NOT working${when}` : "Not tested",
      });
    }
  }

  const captions = (urls: string[], notes: Record<string, { caption?: string }>) => {
    const text = urls.map((u) => notes[u]?.caption?.trim()).filter(Boolean).join("; ");
    if (text) blocks.push({ kind: "text", text: `Photos: ${text}` });
  };

  for (const room of report.rooms) {
    blocks.push({ kind: "heading", text: room.name });
    if (room.notes) blocks.push({ kind: "text", text: room.notes });
    pushPhotos(withMarked(room.photoUrls, room.photoNotes));
    captions(room.photoUrls, room.photoNotes);
    const prevRoom = compareReport?.rooms.find((r) => r.name === room.name);
    for (const el of room.elements) {
      const prev = prevRoom?.elements.find((e) => e.name === el.name);
      const now = el.checked
        ? `${el.condition}${el.cleanliness ? `, ${CLEANLINESS_LABELS[el.cleanliness].toLowerCase()}` : ""}`
        : "not checked";
      const value = prev ? `${now} (was ${prev.condition})` : now;
      blocks.push({
        kind: "row",
        label: `${el.name}${el.notes ? ` — ${el.notes}` : ""}${el.flag ? ` [${FLAG_LABELS[el.flag.type]}]` : ""}`,
        value,
      });
      pushPhotos(withMarked(el.photoUrls, el.photoNotes));
      captions(el.photoUrls, el.photoNotes);
    }
  }

  const signoff = parseSignoff(input.meta);
  const accepted = signoff.comments.filter((c) => c.decision === "accepted");
  if (accepted.length) {
    blocks.push({ kind: "heading", text: "Tenant comments accepted into this report" });
    for (const c of accepted) {
      blocks.push({
        kind: "text",
        text: `${c.room ? `${c.room}${c.element ? `: ${c.element}` : ""}. ` : ""}${c.text} (${c.name}, ${formatWhen(c.createdAt)})${c.reply ? ` Agent: ${c.reply}` : ""}`,
      });
      pushPhotos(c.photoUrls);
    }
  }
  if (signoff.signatures.length || signoff.review) {
    blocks.push({ kind: "heading", text: "Sign-off" });
    blocks.push({ kind: "text", text: signoffLabel(signoffStatus(signoff)) });
    if (signoff.review) {
      blocks.push({
        kind: "text",
        text: `Sent to ${signoff.review.sentTo.map((t) => t.name).join(", ") || "the tenants"} on ${formatWhen(signoff.review.sentAt)} with ${Math.round((new Date(signoff.review.deadline).getTime() - new Date(signoff.review.sentAt).getTime()) / 86_400_000)} days to comment.`,
      });
    }
    for (const sig of signoff.signatures) {
      blocks.push({
        kind: "row",
        label: `${sig.name} (${sig.role})`,
        value: `${formatWhen(sig.signedAt)}${sig.method === "portal" ? ", tenant portal" : ", on the day"}`,
      });
      if (sig.imageUrl) pushPhotos([sig.imageUrl]);
    }
  }

  if (missingPhotos) {
    blocks.push({
      kind: "text",
      text: `${missingPhotos} photo(s) could not be included (not a JPEG or not reachable). They are still on the online report.`,
    });
  }

  if (input.compare) {
    blocks.push({ kind: "rule" });
    blocks.push({
      kind: "text",
      text: `Compared with ${typeLabel(input.compare.type)} (${formatWhen(input.compare.completedAt)})`,
    });
  }

  return buildStyledPdf(blocks);
}

export function renderNoticePdf(input: {
  type: string;
  propertyAddress: string;
  renterName: string;
  servedAt?: Date | string | null;
  effectiveAt?: string | null;
  grounds?: string | null;
  currentRent?: string | number | null;
  proposedRent?: string | number | null;
}): Uint8Array {
  const { site: siteContent, name: tenantName } = getTenant();
  const address = siteContent.contact.address;
  const agencyLabel = address?.line1 ?? tenantName;
  const blocks: PdfBlock[] = [
    { kind: "title", text: noticeTitle(input.type) },
    { kind: "text", text: agencyLabel, bold: true },
    ...(address
      ? ([
          {
            kind: "text" as const,
            text: `${address.line2}, ${address.city} ${address.postcode}`,
          },
        ] as PdfBlock[])
      : []),
    { kind: "rule" },
    { kind: "row", label: "Property", value: input.propertyAddress },
    { kind: "row", label: "Tenant", value: input.renterName },
    { kind: "row", label: "Served", value: formatWhen(input.servedAt) },
  ];
  if (input.effectiveAt) {
    blocks.push({
      kind: "row",
      label: input.type === "section_8" ? "Proceedings from" : "Effective",
      value: input.effectiveAt,
    });
  }
  if (input.currentRent != null) {
    blocks.push({ kind: "row", label: "Current rent", value: money(input.currentRent) });
  }
  if (input.proposedRent != null) {
    blocks.push({ kind: "row", label: "Proposed rent", value: money(input.proposedRent) });
  }
  if (input.grounds) {
    blocks.push({ kind: "heading", text: input.type === "section_8" ? "Grounds" : "Details" });
    for (const para of input.grounds.split(/\n{2,}|\n/)) {
      if (para.trim()) blocks.push(...paragraphBlocks(para.trim()));
    }
  }
  blocks.push({ kind: "spacer" });
  blocks.push(
    ...paragraphBlocks(
      "This record is evidence that the notice was generated and served via the agency platform. It is not a substitute for prescribed statutory form wording where a specific form is required."
    )
  );
  return buildStyledPdf(blocks);
}

export function renderPetDecisionPdf(input: {
  propertyAddress: string;
  renterName: string;
  petDescription: string;
  status: string;
  decidedAt?: Date | string | null;
  notes?: string | null;
}): Uint8Array {
  const { site: siteContent, name: tenantName } = getTenant();
  return buildStyledPdf([
    { kind: "title", text: "Pet request decision" },
    { kind: "text", text: siteContent.contact.address?.line1 ?? tenantName, bold: true },
    { kind: "rule" },
    { kind: "row", label: "Property", value: input.propertyAddress },
    { kind: "row", label: "Tenant", value: input.renterName },
    { kind: "row", label: "Pet", value: input.petDescription },
    { kind: "row", label: "Decision", value: input.status },
    { kind: "row", label: "Date", value: formatWhen(input.decidedAt) },
    ...(input.notes
      ? ([{ kind: "heading", text: "Notes" }, { kind: "text", text: input.notes }] as PdfBlock[])
      : []),
    {
      kind: "text",
      text: "Written decision under the implied pet-consent term in the Housing Act 1988 s.16A (Renters’ Rights Act 2025).",
    },
  ]);
}

export function renderEvidencePackPdf(input: {
  propertyAddress: string;
  renterName: string;
  lines: { title: string; detail: string }[];
}): Uint8Array {
  const { site: siteContent, name: tenantName } = getTenant();
  const blocks: PdfBlock[] = [
    { kind: "title", text: "Tenancy evidence pack" },
    { kind: "text", text: siteContent.contact.address?.line1 ?? tenantName, bold: true },
    { kind: "row", label: "Property", value: input.propertyAddress },
    { kind: "row", label: "Tenant", value: input.renterName },
    { kind: "rule" },
  ];
  for (const line of input.lines) {
    blocks.push({ kind: "heading", text: line.title });
    blocks.push({ kind: "text", text: line.detail });
  }
  if (!input.lines.length) {
    blocks.push({ kind: "text", text: "No served documents recorded yet." });
  }
  return buildStyledPdf(blocks);
}

function noticeTitle(type: string): string {
  if (type === "section_13") return "Rent increase notice (Section 13)";
  if (type === "section_8") return "Notice seeking possession (Section 8)";
  if (type === "rra_info_sheet") return "Renters’ Rights Act information";
  return typeLabel(type);
}

function formatWhen(value?: Date | string | null): string {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString("en-GB");
}

function money(value: string | number): string {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return String(value);
  return `£${n.toFixed(2)}`;
}

export function pdfResponse(bytes: Uint8Array, filename: string): Response {
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDispositionAttachment(filename),
      "Cache-Control": "private, no-store",
    },
  });
}
