import { ELEMENT_CONDITIONS, parseInspectionReport, type InspectionReport } from "./report";

/**
 * Check-in against checkout (or an interim visit): every item whose condition
 * changed, worst first, with the photos from both visits. This is the evidence
 * a deposit scheme asks for when deductions are disputed.
 */

const RANK: Record<string, number> = { excellent: 4, good: 4, fair: 3, poor: 2, damaged: 1, missing: 0 };

export interface ConditionChange {
  room: string;
  element: string;
  before: string | null;
  after: string;
  /** Negative when it got worse. */
  steps: number;
  beforeNotes: string;
  afterNotes: string;
  beforePhotos: string[];
  afterPhotos: string[];
}

export interface MeterChange {
  type: string;
  before: string;
  after: string;
}

export interface ReportComparison {
  worse: ConditionChange[];
  better: ConditionChange[];
  /** Items on the checkout that weren't on the check-in. */
  added: ConditionChange[];
  meters: MeterChange[];
  unchanged: number;
}

export function compareReports(baselineMeta: unknown, currentMeta: unknown): ReportComparison {
  const before: InspectionReport = parseInspectionReport(baselineMeta);
  const after: InspectionReport = parseInspectionReport(currentMeta);
  const out: ReportComparison = { worse: [], better: [], added: [], meters: [], unchanged: 0 };
  for (const room of after.rooms) {
    const prevRoom = before.rooms.find((r) => r.name.trim().toLowerCase() === room.name.trim().toLowerCase());
    for (const el of room.elements) {
      const prev = prevRoom?.elements.find((e) => e.name.trim().toLowerCase() === el.name.trim().toLowerCase());
      const change: ConditionChange = {
        room: room.name,
        element: el.name,
        before: prev?.condition ?? null,
        after: el.condition,
        steps: prev ? (RANK[el.condition] ?? 0) - (RANK[prev.condition] ?? 0) : 0,
        beforeNotes: prev?.notes ?? "",
        afterNotes: el.notes ?? "",
        beforePhotos: prev?.photoUrls ?? [],
        afterPhotos: el.photoUrls ?? [],
      };
      if (!prev) {
        if (el.condition === "poor" || el.condition === "damaged" || el.condition === "missing" || el.notes) out.added.push(change);
        else out.unchanged++;
      } else if (change.steps < 0) out.worse.push(change);
      else if (change.steps > 0) out.better.push(change);
      else out.unchanged++;
    }
  }
  out.worse.sort((a, b) => a.steps - b.steps);
  for (const m of after.meters) {
    const prev = before.meters.find((p) => p.type === m.type);
    if (prev?.reading || m.reading) out.meters.push({ type: m.type, before: prev?.reading ?? "", after: m.reading ?? "" });
  }
  return out;
}

export function conditionLabel(c: string | null): string {
  if (!c) return "not recorded";
  return (ELEMENT_CONDITIONS as readonly string[]).includes(c) ? c : c === "excellent" ? "good" : c.replaceAll("_", " ");
}
