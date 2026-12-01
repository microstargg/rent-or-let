import { NextResponse } from "next/server";
import { bindRequestAgency } from "@/lib/agency";
import { getSiteContentState, publishSiteDocument } from "@/lib/db/queries/website";
import { notifySiteRevalidate } from "@/lib/public-listings";
import { adminOnly, requireWebsiteEditor } from "@/lib/website/guard";
import { describeIssues, siteDocumentSchema } from "@/lib/website/schema";
import type { SiteDocument } from "@repo/site-core";

/** Check the saved draft in full and make it live. */
export async function POST() {
  const guard = await requireWebsiteEditor();
  if (guard.error) return guard.error;
  if (!guard.isAdmin) return adminOnly();

  const agency = await bindRequestAgency();
  const { draft } = await getSiteContentState();
  const parsed = siteDocumentSchema.safeParse(draft);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Some things need fixing before this can go live.", issues: describeIssues(parsed.error) },
      { status: 422 }
    );
  }
  await publishSiteDocument(parsed.data as SiteDocument, guard.who);
  await notifySiteRevalidate(["/"], [`site:${agency.slug}`]);
  return NextResponse.json({ ok: true, publishedAt: new Date().toISOString() });
}
