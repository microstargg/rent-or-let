import { and, desc, eq, sql } from "drizzle-orm";
import { getAgencyBySlug } from "@repo/config/server";
import type { SiteDocument } from "@repo/site-core";
import { db } from "../index";
import { agencyEq, currentAgencyId, ensureAgency } from "../agency-scope";
import { agencies, websiteContent, websiteVersions } from "../schema";
import { normalizeSiteDocument } from "@/lib/website/document";

/** How many published versions are kept for restore. */
export const SITE_VERSIONS_KEPT = 20;

/** Paid add-on switch, set by Let Flow directly in the database. */
export async function isWebsiteEditorEnabled(): Promise<boolean> {
  try {
    await ensureAgency();
    const [row] = await db
      .select({ on: agencies.websiteEditorEnabled })
      .from(agencies)
      .where(eq(agencies.slug, currentAgencyId()))
      .limit(1);
    return row?.on === true;
  } catch (err) {
    console.error("[website] editor switch lookup failed", err);
    return false;
  }
}

export interface SiteContentState {
  draft: SiteDocument;
  /** True when the draft differs from what is live. */
  hasUnpublishedChanges: boolean;
  publishedAt: string | null;
  publishedBy: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

async function getRow() {
  await ensureAgency();
  const [row] = await db
    .select()
    .from(websiteContent)
    .where(agencyEq(websiteContent.agencyId))
    .limit(1);
  return row ?? null;
}

export async function getSiteContentState(): Promise<SiteContentState> {
  const row = await getRow();
  const agency = getAgencyBySlug(currentAgencyId());
  const draft = normalizeSiteDocument(row?.draft ?? row?.published, agency);
  const published = row?.published ? normalizeSiteDocument(row.published, agency) : null;
  return {
    draft,
    hasUnpublishedChanges: !published || JSON.stringify(published) !== JSON.stringify(draft),
    publishedAt: iso(row?.publishedAt),
    publishedBy: row?.publishedBy ?? null,
    updatedAt: iso(row?.updatedAt),
    updatedBy: row?.updatedBy ?? null,
  };
}

export async function saveSiteDraft(doc: SiteDocument, by: string | null) {
  await ensureAgency();
  const agencyId = currentAgencyId();
  await db
    .insert(websiteContent)
    .values({ agencyId, draft: doc, updatedAt: new Date(), updatedBy: by })
    .onConflictDoUpdate({
      target: websiteContent.agencyId,
      set: { draft: doc, updatedAt: new Date(), updatedBy: by },
    });
}

async function pruneVersions(agencyId: string) {
  const keep = await db
    .select({ id: websiteVersions.id })
    .from(websiteVersions)
    .where(eq(websiteVersions.agencyId, agencyId))
    .orderBy(desc(websiteVersions.publishedAt))
    .limit(SITE_VERSIONS_KEPT);
  if (keep.length < SITE_VERSIONS_KEPT) return;
  await db.delete(websiteVersions).where(
    and(
      eq(websiteVersions.agencyId, agencyId),
      sql`${websiteVersions.id} NOT IN (${sql.join(
        keep.map((k) => sql`${k.id}`),
        sql`, `
      )})`
    )
  );
}

/** Make `doc` live (and the draft), and keep it in the history. */
export async function publishSiteDocument(doc: SiteDocument, by: string | null) {
  await ensureAgency();
  const agencyId = currentAgencyId();
  const now = new Date();
  await db
    .insert(websiteContent)
    .values({
      agencyId,
      draft: doc,
      published: doc,
      publishedAt: now,
      publishedBy: by,
      updatedAt: now,
      updatedBy: by,
    })
    .onConflictDoUpdate({
      target: websiteContent.agencyId,
      set: { draft: doc, published: doc, publishedAt: now, publishedBy: by, updatedAt: now, updatedBy: by },
    });
  await db.insert(websiteVersions).values({ agencyId, content: doc, publishedAt: now, publishedBy: by });
  await pruneVersions(agencyId);
}

/** Throw away unpublished changes. */
export async function discardSiteDraft() {
  await ensureAgency();
  await db
    .update(websiteContent)
    .set({ draft: sql`${websiteContent.published}`, updatedAt: new Date() })
    .where(agencyEq(websiteContent.agencyId));
}

export async function listSiteVersions() {
  await ensureAgency();
  const rows = await db
    .select({
      id: websiteVersions.id,
      publishedAt: websiteVersions.publishedAt,
      publishedBy: websiteVersions.publishedBy,
    })
    .from(websiteVersions)
    .where(agencyEq(websiteVersions.agencyId))
    .orderBy(desc(websiteVersions.publishedAt))
    .limit(SITE_VERSIONS_KEPT);
  return rows.map((r) => ({ id: r.id, publishedAt: iso(r.publishedAt)!, publishedBy: r.publishedBy }));
}

export async function getSiteVersion(id: string): Promise<SiteDocument | null> {
  await ensureAgency();
  const [row] = await db
    .select({ content: websiteVersions.content })
    .from(websiteVersions)
    .where(and(eq(websiteVersions.id, id), agencyEq(websiteVersions.agencyId)))
    .limit(1);
  return row ? normalizeSiteDocument(row.content, getAgencyBySlug(currentAgencyId())) : null;
}

/** What the public site shows: the live copy, or the draft for a signed preview. */
export async function getPublicSiteDocument(which: "published" | "draft") {
  const row = await getRow();
  if (!row) return { document: null, publishedAt: null };
  const raw = which === "draft" ? (row.draft ?? row.published) : row.published;
  return {
    document: raw ? normalizeSiteDocument(raw, getAgencyBySlug(currentAgencyId())) : null,
    publishedAt: iso(row.publishedAt),
  };
}

