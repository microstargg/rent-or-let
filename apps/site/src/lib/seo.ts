import type { Metadata } from "next";
import type { SeoPageKey } from "@repo/site-core";
import { getSiteDocument } from "./agency";

/** Search title and description the agency set in the platform's Website area. */
export async function withSeo(key: SeoPageKey, base: Metadata): Promise<Metadata> {
  const seo = (await getSiteDocument())?.seo?.[key];
  if (!seo?.title && !seo?.description) return base;
  return {
    ...base,
    ...(seo.title ? { title: key === "home" ? { absolute: seo.title } : seo.title } : {}),
    ...(seo.description ? { description: seo.description } : {}),
  };
}
