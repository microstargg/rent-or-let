import { NextResponse } from "next/server";
import type { PublicSitePayload } from "@repo/site-core";
import { bindAgencyFromRequest } from "@/lib/agency";
import { publicCorsPreflight, withPublicCors } from "@/lib/public-cors";
import { getPublicSiteDocument } from "@/lib/db/queries/website";

export async function OPTIONS(request: Request) {
  const agency = bindAgencyFromRequest(request);
  return publicCorsPreflight(agency, request);
}

/**
 * Website content edited in the platform. `?draft=1` returns the unpublished draft,
 * only to the public site's server (Bearer = the agency's revalidate secret).
 */
export async function GET(request: Request) {
  const agency = bindAgencyFromRequest(request);
  const wantsDraft = new URL(request.url).searchParams.get("draft") === "1";
  if (wantsDraft) {
    const secret = agency.runtime.revalidateSecret;
    if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  let body: PublicSitePayload = { document: null, publishedAt: null };
  if (agency.runtime.databaseUrl || process.env.DATABASE_URL) {
    try {
      body = await getPublicSiteDocument(wantsDraft ? "draft" : "published");
    } catch (err) {
      console.error("[public/site] content lookup failed", err);
      return withPublicCors(
        NextResponse.json({ error: "Content unavailable" }, { status: 503 }),
        agency,
        request
      );
    }
  }
  const res = NextResponse.json(body, {
    headers: { "Cache-Control": "no-store" },
  });
  return withPublicCors(res, agency, request);
}
