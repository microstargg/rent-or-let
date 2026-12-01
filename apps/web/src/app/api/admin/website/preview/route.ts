import { NextResponse } from "next/server";
import { siteUrlFor } from "@repo/config/server";
import { bindRequestAgency } from "@/lib/agency";
import { requireWebsiteEditor } from "@/lib/website/guard";
import { createPreviewToken } from "@/lib/website/preview-token";

/** Signed link that opens the public site showing the saved draft. */
export async function POST(request: Request) {
  const guard = await requireWebsiteEditor();
  if (guard.error) return guard.error;
  const agency = await bindRequestAgency();
  const site = siteUrlFor(agency);
  const secret = agency.runtime.revalidateSecret;
  if (!site || !secret) {
    return NextResponse.json({ error: "Preview is not set up for this website yet." }, { status: 501 });
  }
  const body = (await request.json().catch(() => ({}))) as { path?: string };
  const path = typeof body.path === "string" && /^\/[a-z0-9/-]*$/i.test(body.path) ? body.path : "/";
  const url = new URL("/api/draft", site);
  url.searchParams.set("token", createPreviewToken(secret, agency.slug));
  url.searchParams.set("path", path);
  return NextResponse.json({ url: url.toString() });
}
