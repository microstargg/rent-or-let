import { NextResponse } from "next/server";
import { siteUrlFor } from "@repo/config/server";
import { bindRequestAgency } from "@/lib/agency";
import { getSiteContentState, listSiteVersions, saveSiteDraft } from "@/lib/db/queries/website";
import { requireWebsiteEditor } from "@/lib/website/guard";

/** Largest draft accepted (JSON characters). The PMS site is about 25k. */
const MAX_DRAFT_CHARS = 400_000;

export async function GET() {
  const guard = await requireWebsiteEditor();
  if (guard.error) return guard.error;
  const agency = await bindRequestAgency();
  const [state, versions] = await Promise.all([getSiteContentState(), listSiteVersions()]);
  return NextResponse.json({
    ...state,
    versions,
    isAdmin: guard.isAdmin,
    siteUrl: siteUrlFor(agency),
    previewAvailable: Boolean(agency.runtime.revalidateSecret && siteUrlFor(agency)),
  });
}

/** Save the draft. Checked in full on publish, so half-finished sections can be saved. */
export async function PUT(request: Request) {
  const guard = await requireWebsiteEditor();
  if (guard.error) return guard.error;
  const raw = await request.text();
  if (raw.length > MAX_DRAFT_CHARS) {
    return NextResponse.json({ error: "This draft is too large to save." }, { status: 413 });
  }
  let body: { document?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid draft" }, { status: 400 });
  }
  const doc = body.document as { version?: unknown; site?: unknown } | undefined;
  if (!doc || doc.version !== 1 || typeof doc.site !== "object") {
    return NextResponse.json({ error: "Invalid draft" }, { status: 400 });
  }
  await saveSiteDraft(body.document as Parameters<typeof saveSiteDraft>[0], guard.who);
  return NextResponse.json({ ok: true, savedAt: new Date().toISOString() });
}
