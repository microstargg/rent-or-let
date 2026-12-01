import type { Agency } from "@repo/config/server";
import { DEFAULT_APPLY_FORM, type SiteDocument } from "@repo/site-core";

/** The site as it stands in code (tenants/<slug>/site.ts): the starting point for a first edit. */
export function defaultSiteDocument(agency: Agency): SiteDocument {
  const { config } = agency;
  return {
    version: 1,
    site: structuredClone(config.site),
    brand: { logoLines: [...config.logo.lines] as [string, string, string] },
    seo: {},
    pages: [],
    applyForm: structuredClone(DEFAULT_APPLY_FORM),
  };
}

/** Fill gaps in a stored document (older shape or partial) from the defaults. */
export function normalizeSiteDocument(raw: unknown, agency: Agency): SiteDocument {
  const base = defaultSiteDocument(agency);
  if (!raw || typeof raw !== "object") return base;
  const doc = raw as Partial<SiteDocument>;
  return {
    version: 1,
    site: { ...base.site, ...(doc.site ?? {}) },
    brand: { ...base.brand, ...(doc.brand ?? {}) },
    seo: { ...(doc.seo ?? {}) },
    pages: Array.isArray(doc.pages) ? doc.pages : [],
    applyForm: {
      ...base.applyForm,
      ...(doc.applyForm ?? {}),
      sections: { ...base.applyForm.sections, ...(doc.applyForm?.sections ?? {}) },
      questions: Array.isArray(doc.applyForm?.questions) ? doc.applyForm.questions : [],
    },
  };
}
