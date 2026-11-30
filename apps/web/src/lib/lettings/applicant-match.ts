/**
 * Applicant register: what someone is looking for, kept on their enquiry
 * (enquiries.criteria), and whether a home suits them. No database here so it
 * can be tested on its own.
 */

export interface ApplicantCriteria {
  min_beds?: number | null;
  max_rent?: number | null;
  /** Postcode starts ("TS5") or town/street names. Empty means anywhere. */
  areas?: string[];
  /** They asked to be emailed when a matching home comes up. */
  alerts?: boolean;
  /** Property ids already emailed to them. */
  alerted?: string[];
  stopped_at?: string | null;
}

export interface MatchableProperty {
  id: string;
  bedrooms: number;
  pricePcm: string | number;
  postcode: string;
  town: string;
  street: string;
}

export function parseCriteria(raw: unknown): ApplicantCriteria | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);
  return {
    min_beds: num(c.min_beds),
    max_rent: num(c.max_rent),
    areas: Array.isArray(c.areas) ? c.areas.filter((a): a is string => typeof a === "string" && a.trim() !== "") : [],
    alerts: c.alerts === true,
    alerted: Array.isArray(c.alerted) ? c.alerted.filter((a): a is string => typeof a === "string") : [],
    stopped_at: typeof c.stopped_at === "string" ? c.stopped_at : null,
  };
}

/** "TS5 6AB" -> "TS5" */
export function outwardCode(postcode: string): string {
  const clean = postcode.toUpperCase().replace(/\s+/g, "");
  return clean.length > 3 ? clean.slice(0, clean.length - 3) : clean;
}

/** A website enquiry about one home: look for the same size, around the same rent, in the same area. */
export function criteriaFromProperty(p: MatchableProperty, alerts: boolean): ApplicantCriteria {
  return {
    min_beds: p.bedrooms || null,
    max_rent: Math.round((Number(p.pricePcm) || 0) * 1.15) || null,
    areas: [outwardCode(p.postcode)].filter(Boolean),
    alerts,
    alerted: [p.id],
  };
}

function areaMatches(area: string, p: MatchableProperty): boolean {
  const a = area.trim().toUpperCase();
  const compact = a.replace(/\s+/g, "");
  const pc = p.postcode.toUpperCase().replace(/\s+/g, "");
  const out = outwardCode(pc);
  // "TS" = the whole postcode area.
  if (/^[A-Z]{1,2}$/.test(compact) && out.replace(/\d.*$/, "") === compact) return true;
  if (/^[A-Z]{1,2}\d/.test(compact)) {
    // "TS1" must not match "TS10"; "TS1 4" (a sector) matches the start of the full postcode.
    return compact.length <= out.length ? compact === out : pc.startsWith(compact);
  }
  return p.town.toUpperCase().includes(a) || p.street.toUpperCase().includes(a);
}

export function propertyMatches(p: MatchableProperty, c: ApplicantCriteria): boolean {
  if (c.min_beds && p.bedrooms < c.min_beds) return false;
  if (c.max_rent && Number(p.pricePcm) > c.max_rent) return false;
  if (c.areas?.length && !c.areas.some((a) => areaMatches(a, p))) return false;
  return true;
}

export function describeCriteria(c: ApplicantCriteria): string {
  const parts: string[] = [];
  if (c.min_beds) parts.push(`${c.min_beds}+ bed`);
  if (c.max_rent) parts.push(`up to £${c.max_rent.toLocaleString("en-GB")} pcm`);
  if (c.areas?.length) parts.push(c.areas.join(", "));
  return parts.join(" · ") || "Anything";
}
