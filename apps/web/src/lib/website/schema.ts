import { z } from "zod";
import {
  isUsablePageSlug,
  MAX_APPLY_QUESTIONS,
  SEO_PAGE_KEYS,
  type SiteDocument,
} from "@repo/site-core";

/** Trimmed text with a length cap. */
const text = (max: number) => z.string().trim().max(max);
const req = (max: number) => text(max).min(1, "Required");
const opt = (max: number) => text(max).optional();
const titled = z.object({ title: req(120), description: text(600) });
const hex = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #1a2b3c")
  .optional()
  .or(z.literal("").transform(() => undefined));
const href = z
  .string()
  .trim()
  .max(500)
  .refine((v) => /^(https?:\/\/|mailto:|tel:|\/(?!\/))/i.test(v), "Use a full web address or a page like /contact");

const siteContentSchema = z.object({
  hero: z.object({ subtitle: req(400) }),
  region: opt(120),
  home: z
    .object({
      eyebrow: text(80),
      title: req(160),
      trustPoints: z.array(titled.extend({ stat: opt(20) })).max(6),
      landlordsBlurb: text(300),
      tenantsBlurb: text(300),
    })
    .optional(),
  about: z.object({
    summary: req(1500),
    paragraphs: z.array(text(2000)).max(12),
    highlights: z.array(titled).max(8),
    sidebar: opt(800),
    whyChoose: opt(400),
    pillars: z.array(titled).max(6).optional(),
  }),
  contact: z.object({
    phone: opt(40),
    fax: opt(40),
    email: z.string().trim().email("Enter a valid email"),
    address: z
      .object({ line1: text(120), line2: text(120), city: text(80), postcode: text(12) })
      .optional(),
    hours: z.array(z.object({ day: req(30), hours: req(40) })).max(7).optional(),
  }),
  cmp: z.object({ scheme: req(160), certificateUrl: text(500) }),
  legal: z
    .object({
      companyName: opt(160),
      companyNumber: opt(20),
      icoRegistrationNumber: opt(20),
      privacyEmail: opt(160),
    })
    .optional(),
  memberships: z.array(req(160)).max(12),
  deposits: z.object({ note: req(800) }),
  fees: z.object({
    holdingDepositNote: req(400),
    tenancyDepositNote: req(400),
    permittedPaymentsUrl: text(500),
  }),
  landlords: z.object({
    hero: z.object({ eyebrow: text(80), title: req(160), subtitle: text(400) }),
    intro: z.array(text(2000)).max(10),
    services: z.array(req(200)).max(20),
    contractors: text(1500),
    fees: z.object({
      summary: text(600),
      // Letting agents must publish their landlord fees, so the table can never be emptied.
      items: z
        .array(
          z.object({
            category: req(80),
            fees: z
              .array(z.object({ label: req(120), amount: req(80), note: opt(300) }))
              .min(1, "Each fee group needs at least one fee"),
          })
        )
        .min(1, "The fee table cannot be empty"),
    }),
  }),
  tenants: z.object({
    hero: z.object({ eyebrow: text(80), title: req(160), subtitle: text(400) }),
    trustPoints: z.array(titled).max(6),
    intro: text(2000),
    benefits: text(2000),
    choosingArea: z.object({ title: text(120), intro: text(600), points: z.array(req(200)).max(12) }),
    findingProperty: z.object({ title: text(120), paragraphs: z.array(text(1500)).max(6) }),
    securingProperty: z.object({ title: text(120), steps: z.array(titled).max(8) }),
    // Tenant Fees Act: the permitted payments list must stay on the site.
    permittedPayments: z.array(req(300)).min(1, "Permitted payments cannot be empty").max(15),
    livingInHome: z.object({ title: text(120), intro: text(600), points: z.array(titled).max(8) }),
    responsibilities: z.object({
      title: text(120),
      intro: text(600),
      points: z.array(req(300)).max(12),
      outro: text(800),
    }),
    confidentiality: text(600),
  }),
});

const sectionSchema = z.discriminatedUnion("type", [
  z.object({ id: req(40), type: z.literal("text"), heading: opt(160), body: req(8000) }),
  z.object({
    id: req(40),
    type: z.literal("imageText"),
    heading: opt(160),
    body: req(4000),
    imageUrl: z.string().trim().url("Upload a photo"),
    imageAlt: req(200),
    imageSide: z.enum(["left", "right"]),
  }),
  z.object({
    id: req(40),
    type: z.literal("list"),
    heading: opt(160),
    intro: opt(600),
    items: z.array(req(300)).min(1).max(30),
  }),
  z.object({
    id: req(40),
    type: z.literal("steps"),
    heading: opt(160),
    items: z.array(titled).min(1).max(10),
  }),
  z.object({
    id: req(40),
    type: z.literal("faq"),
    heading: opt(160),
    items: z.array(z.object({ question: req(200), answer: req(2000) })).min(1).max(30),
  }),
  z.object({
    id: req(40),
    type: z.literal("cta"),
    heading: req(160),
    body: opt(600),
    buttonLabel: req(40),
    buttonHref: href,
  }),
]);

const pageSchema = z.object({
  id: req(40),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .refine(isUsablePageSlug, "Use lower-case words and dashes, and not the name of an existing page"),
  title: req(120),
  description: opt(300),
  showInMenu: z.boolean(),
  sections: z.array(sectionSchema).max(30),
});

const questionSchema = z
  .object({
    id: req(40),
    label: req(200),
    type: z.enum(["short", "long", "yesno", "choice"]),
    required: z.boolean(),
    options: z.array(req(100)).max(12).optional(),
  })
  .refine((q) => q.type !== "choice" || (q.options?.length ?? 0) >= 2, {
    message: "A pick-one question needs at least two choices",
    path: ["options"],
  });

const seoSchema = z.object({ title: opt(70), description: opt(160) });

export const siteDocumentSchema = z
  .object({
    version: z.literal(1),
    site: siteContentSchema,
    brand: z.object({
      logoLines: z.tuple([text(30), text(30), text(30)]).optional(),
      primaryColor: hex,
      accentColor: hex,
    }),
    seo: z.object(Object.fromEntries(SEO_PAGE_KEYS.map((k) => [k, seoSchema.optional()])) as Record<
      (typeof SEO_PAGE_KEYS)[number],
      z.ZodOptional<typeof seoSchema>
    >),
    pages: z.array(pageSchema).max(30),
    applyForm: z.object({
      heading: opt(120),
      intro: opt(800),
      requirements: z.array(req(200)).max(10).optional(),
      thankYou: opt(600),
      sections: z.object({
        income: z.boolean(),
        moveIn: z.boolean(),
        occupants: z.boolean(),
        pets: z.boolean(),
        additionalInfo: z.boolean(),
      }),
      questions: z.array(questionSchema).max(MAX_APPLY_QUESTIONS),
    }),
  })
  .superRefine((doc, ctx) => {
    const seen = new Set<string>();
    doc.pages.forEach((page, i) => {
      if (seen.has(page.slug)) {
        ctx.addIssue({ code: "custom", path: ["pages", i, "slug"], message: "Two pages share this web address" });
      }
      seen.add(page.slug);
    });
  });

/** Readable list of what is wrong, for the editor. */
export function describeIssues(error: z.ZodError): string[] {
  return error.issues.slice(0, 12).map((issue) => {
    const where = issue.path.join(" › ");
    return where ? `${where}: ${issue.message}` : issue.message;
  });
}

export type ValidSiteDocument = z.infer<typeof siteDocumentSchema>;

// Compile-time check that the schema output matches the shared type.
const _shapeCheck = (doc: ValidSiteDocument): SiteDocument => doc as SiteDocument;
void _shapeCheck;
