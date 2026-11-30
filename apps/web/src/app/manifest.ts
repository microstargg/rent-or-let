import type { MetadataRoute } from "next";
import { bindRequestAgency } from "@/lib/agency";

/**
 * Lets staff, tenants and landlords add the app to their phone's home screen.
 * It opens at /auth/continue, which sends each person to their own area.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const agency = await bindRequestAgency();
  const { config } = agency;
  const theme = config.theme?.navy ?? "#1a2b3c";
  return {
    name: config.name,
    short_name: config.shortName ?? config.name,
    description: `${config.name}: rent, repairs and documents`,
    start_url: "/auth/continue",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: theme,
    icons: [
      { src: `/agencies/${agency.slug}/apple-icon.svg`, sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
