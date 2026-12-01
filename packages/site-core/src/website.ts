import type { SiteContent } from "../../config/src/types";

/**
 * Website content agencies edit from the platform (Website area). The platform
 * stores one draft and one published copy per agency; the public site reads the
 * published copy and falls back to tenants/<slug>/site.ts when there is none.
 */

export type SiteSection =
  | { id: string; type: "text"; heading?: string; body: string }
  | {
      id: string;
      type: "imageText";
      heading?: string;
      body: string;
      imageUrl: string;
      imageAlt: string;
      imageSide: "left" | "right";
    }
  | { id: string; type: "list"; heading?: string; intro?: string; items: string[] }
  | { id: string; type: "steps"; heading?: string; items: Array<{ title: string; description: string }> }
  | { id: string; type: "faq"; heading?: string; items: Array<{ question: string; answer: string }> }
  | { id: string; type: "cta"; heading: string; body?: string; buttonLabel: string; buttonHref: string };

export type SiteSectionType = SiteSection["type"];

export interface SitePage {
  id: string;
  /** Web address on the site, e.g. "student-lets" → /student-lets */
  slug: string;
  title: string;
  /** Short line under the title, also used as the search description. */
  description?: string;
  showInMenu: boolean;
  sections: SiteSection[];
}

/** Menu entry for a custom page (what the header and footer need). */
export interface SitePageLink {
  slug: string;
  title: string;
}

export interface SiteBrand {
  /** Three-line text logo. */
  logoLines?: [string, string, string];
  /** Hex colours for the standard layout (Veri keeps its own design). */
  primaryColor?: string;
  accentColor?: string;
}

export interface SeoFields {
  title?: string;
  description?: string;
}

/** Pages whose search title and description can be overridden. */
export const SEO_PAGE_KEYS = ["home", "properties", "landlords", "tenants", "about", "contact", "apply"] as const;
export type SeoPageKey = (typeof SEO_PAGE_KEYS)[number];

export type ApplyQuestionType = "short" | "long" | "yesno" | "choice";

export interface ApplyQuestion {
  id: string;
  label: string;
  type: ApplyQuestionType;
  required: boolean;
  /** Choices for type "choice". */
  options?: string[];
}

export interface ApplyFormSettings {
  heading?: string;
  intro?: string;
  /** "What you will need" list shown above the form. */
  requirements?: string[];
  thankYou?: string;
  /** Optional parts of the form. Name, contact, employment and address always show. */
  sections: {
    income: boolean;
    moveIn: boolean;
    occupants: boolean;
    pets: boolean;
    additionalInfo: boolean;
  };
  questions: ApplyQuestion[];
}

export const MAX_APPLY_QUESTIONS = 10;

export const DEFAULT_APPLY_FORM: ApplyFormSettings = {
  sections: { income: true, moveIn: true, occupants: true, pets: true, additionalInfo: true },
  questions: [],
};

/** Everything the agency edits, as stored on the platform. */
export interface SiteDocument {
  version: 1;
  site: SiteContent;
  brand: SiteBrand;
  seo: Partial<Record<SeoPageKey, SeoFields>>;
  pages: SitePage[];
  applyForm: ApplyFormSettings;
}

/** GET /api/v1/public/site */
export interface PublicSitePayload {
  /** Null until the agency first publishes from the platform. */
  document: SiteDocument | null;
  publishedAt: string | null;
}

/** Top-level paths a custom page can never use. */
export const RESERVED_PAGE_SLUGS = [
  "about",
  "api",
  "apply",
  "complaints",
  "contact",
  "landlords",
  "legal",
  "preview",
  "properties",
  "tenants",
  "agencies",
  "documents",
  "_next",
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
] as const;

export const PAGE_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isUsablePageSlug(slug: string): boolean {
  return (
    PAGE_SLUG_PATTERN.test(slug) &&
    slug.length <= 60 &&
    !(RESERVED_PAGE_SLUGS as readonly string[]).includes(slug)
  );
}

/* ---------- Simple formatted text ---------- */

/**
 * Body text supports blank-line paragraphs, "- " bullet lines, **bold** and
 * [links](https://…). No HTML: the parser returns plain tokens the site renders.
 */
export type RichInline =
  | { kind: "text"; text: string }
  | { kind: "bold"; text: string }
  | { kind: "link"; text: string; href: string };

export type RichBlock =
  | { kind: "paragraph"; inline: RichInline[] }
  | { kind: "list"; items: RichInline[][] };

/** Only web, email, phone and same-site links. */
export function safeHref(raw: string): string | null {
  const href = raw.trim();
  if (/^https?:\/\/[^\s]+$/i.test(href)) return href;
  if (/^mailto:[^\s]+$/i.test(href)) return href;
  if (/^tel:[+\d\s()-]+$/i.test(href)) return href.replace(/\s/g, "");
  if (/^\/(?!\/)[^\s]*$/.test(href)) return href;
  return null;
}

export function parseInline(text: string): RichInline[] {
  const out: RichInline[] = [];
  const pattern = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) out.push({ kind: "text", text: text.slice(last, index) });
    if (match[1] != null) {
      out.push({ kind: "bold", text: match[1] });
    } else {
      const href = safeHref(match[3] ?? "");
      out.push(href ? { kind: "link", text: match[2] ?? "", href } : { kind: "text", text: match[0] });
    }
    last = index + match[0].length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

export function parseRichText(body: string): RichBlock[] {
  const blocks: RichBlock[] = [];
  for (const chunk of body.replace(/\r\n/g, "\n").split(/\n\s*\n/)) {
    const lines = chunk.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim());
    if (!lines.length) continue;
    if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
      blocks.push({ kind: "list", items: lines.map((l) => parseInline(l.replace(/^\s*[-*]\s+/, ""))) });
    } else {
      blocks.push({ kind: "paragraph", inline: parseInline(lines.join(" ")) });
    }
  }
  return blocks;
}

/* ---------- Draft preview links ---------- */

/** Platform → site: proves a preview link came from the platform (shared REVALIDATE_SECRET). */
export const PREVIEW_TOKEN_TTL_SECONDS = 60 * 60;
