import { NextResponse } from "next/server";
import { draftMode } from "next/headers";
import { getBaseAgency } from "@/lib/agency";
import { verifyPreviewToken } from "@/lib/preview-token";

function safePath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

/** Opened from the platform's Website area: shows the unpublished draft to this browser. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const secret = process.env.REVALIDATE_SECRET?.trim();
  const agency = await getBaseAgency();
  const token = url.searchParams.get("token") ?? "";
  if (!secret || !verifyPreviewToken(secret, token, agency.slug)) {
    return new NextResponse("This preview link has expired. Open Preview again from the platform.", {
      status: 401,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  (await draftMode()).enable();
  return NextResponse.redirect(new URL(safePath(url.searchParams.get("path")), url));
}
