import { NextResponse } from "next/server";
import { z } from "zod";
import { bindRequestAgency } from "@/lib/agency";
import { getSiteVersion, publishSiteDocument } from "@/lib/db/queries/website";
import { notifySiteRevalidate } from "@/lib/public-listings";
import { adminOnly, requireWebsiteEditor } from "@/lib/website/guard";

const bodySchema = z.object({ id: z.string().uuid() });

/** Put an earlier published version live again. */
export async function POST(request: Request) {
  const guard = await requireWebsiteEditor();
  if (guard.error) return guard.error;
  if (!guard.isAdmin) return adminOnly();
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid version" }, { status: 400 });

  const agency = await bindRequestAgency();
  const version = await getSiteVersion(parsed.data.id);
  if (!version) return NextResponse.json({ error: "Version not found" }, { status: 404 });
  await publishSiteDocument(version, guard.who);
  await notifySiteRevalidate(["/"], [`site:${agency.slug}`]);
  return NextResponse.json({ ok: true });
}
