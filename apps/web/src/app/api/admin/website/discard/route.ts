import { NextResponse } from "next/server";
import { discardSiteDraft } from "@/lib/db/queries/website";
import { requireWebsiteEditor } from "@/lib/website/guard";

/** Throw away unpublished changes and go back to what is live. */
export async function POST() {
  const guard = await requireWebsiteEditor();
  if (guard.error) return guard.error;
  await discardSiteDraft();
  return NextResponse.json({ ok: true });
}
