import { cache } from "react";
import { draftMode } from "next/headers";
import { AGENCY_SLUG_HEADER } from "@repo/config/host";
import { platformUrlFor, type Agency } from "@repo/config/runtime";
import { PUBLIC_API, type PublicSitePayload, type SiteDocument } from "@repo/site-core";

/** Cache tag the platform revalidates when an agency publishes. */
export function siteContentTag(slug: string): string {
  return `site:${slug}`;
}

async function isPreviewing(): Promise<boolean> {
  try {
    return (await draftMode()).isEnabled;
  } catch {
    return false;
  }
}

/**
 * Website content the agency published from the platform, or null to use the copy in
 * tenants/<slug>/site.ts. A platform outage also returns null, so the site never blanks.
 * In preview mode (signed link from the platform) the unpublished draft is returned.
 */
export const fetchSiteDocument = cache(async (agency: Agency): Promise<SiteDocument | null> => {
  const preview = await isPreviewing();
  const secret = process.env.REVALIDATE_SECRET?.trim();
  const url = `${platformUrlFor(agency)}${PUBLIC_API.site}${preview && secret ? "?draft=1" : ""}`;
  try {
    const res = await fetch(url, {
      headers: {
        [AGENCY_SLUG_HEADER]: agency.slug,
        ...(preview && secret ? { Authorization: `Bearer ${secret}` } : {}),
      },
      ...(preview
        ? { cache: "no-store" as const }
        : { next: { tags: ["site", siteContentTag(agency.slug)], revalidate: 300 } }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as PublicSitePayload;
    return body.document ?? null;
  } catch (error) {
    console.error("[site] website content unavailable, using built-in copy", error);
    return null;
  }
});

/** Agency config with the published website content laid over it. */
export function applySiteDocument(agency: Agency, doc: SiteDocument | null): Agency {
  if (!doc) return agency;
  const lines = doc.brand.logoLines;
  const logo =
    lines && lines.some((l) => l.trim())
      ? { type: "text" as const, lines: lines.map((l) => l.trim()) as [string, string, string] }
      : agency.config.logo;
  return {
    ...agency,
    config: {
      ...agency.config,
      logo,
      site: doc.site,
      menuPages: doc.pages.filter((p) => p.showInMenu).map((p) => ({ slug: p.slug, title: p.title })),
    },
  };
}
