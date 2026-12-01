import type { TenantConfig } from "../../packages/config/src/types";
import { siteContent } from "./site";

/**
 * Fictional agency for sales demos and the public demo on demo.letflow.app.
 * `domain` is the demo's public agency website (the letflow-sites main deployment),
 * not the platform, so "View website" and listing links go to the site.
 */
const config: TenantConfig = {
  id: "demo",
  name: "LetFlow Demo Lettings",
  shortName: "Demo",
  productName: "LetFlow Demo",
  domain: "https://letflow-sites-git-main-bens-projects-a61fe932.vercel.app",
  paymentRefPrefix: "DEM",
  logo: {
    type: "text",
    lines: ["LetFlow", "Demo", "Lettings"],
  },
  theme: {
    navy: "#1f2a44",
    blue: "#7c5cff",
  },
  site: siteContent,
};

export default config;
