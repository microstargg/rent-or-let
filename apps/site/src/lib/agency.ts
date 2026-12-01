import { cache } from "react";
import { headers } from "next/headers";
import { AGENCY_SLUG_HEADER } from "@repo/config/host";
import {
  getAgencyBySlug,
  platformUrlFor,
  resolveAgencySlug,
  type Agency,
} from "@repo/config/runtime";
import type { SiteDocument } from "@repo/site-core";
import { applySiteDocument, fetchSiteDocument } from "./site-content";

/** Agency for this request, from the middleware header or Host, as built into the code. */
export const getBaseAgency = cache(async (): Promise<Agency> => {
  const h = await headers();
  const headerSlug = h.get(AGENCY_SLUG_HEADER);
  if (headerSlug) return getAgencyBySlug(headerSlug);
  const slug = resolveAgencySlug(
    h.get("x-forwarded-host") ?? h.get("host"),
    headerSlug
  );
  return getAgencyBySlug(slug);
});

/** Website content edited in the platform, or null when the agency has not published any. */
export const getSiteDocument = cache(async (): Promise<SiteDocument | null> => {
  return fetchSiteDocument(await getBaseAgency());
});

/** Agency for this request with its published website content applied. */
export const getSiteAgency = cache(async (): Promise<Agency> => {
  const [agency, doc] = await Promise.all([getBaseAgency(), getSiteDocument()]);
  return applySiteDocument(agency, doc);
});

export function platformOrigin(agency: Agency): string {
  return platformUrlFor(agency);
}
