import { NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { randomUUID } from "crypto";
import { bindRequestAgency } from "@/lib/agency";
import { requireWebsiteEditor } from "@/lib/website/guard";
import { sniffDocumentType } from "@/lib/storage/private-files";

const TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_BYTES = 4 * 1024 * 1024;

/** Photo for a website section. Public storage, like property photos. */
export async function POST(request: Request) {
  const guard = await requireWebsiteEditor();
  if (guard.error) return guard.error;
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ error: "Photo storage is not configured" }, { status: 500 });
  }
  const agency = await bindRequestAgency();
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a photo" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Photos must be under 4 MB" }, { status: 400 });
  // Check the real bytes, not the browser's label: public files must never be HTML or SVG.
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sniffed = sniffDocumentType(bytes);
  const ext = sniffed ? TYPES[sniffed] : undefined;
  if (!sniffed || !ext) return NextResponse.json({ error: "Use a JPG, PNG or WebP photo" }, { status: 400 });

  const blob = await put(`website/${agency.slug}/${randomUUID()}.${ext}`, Buffer.from(bytes), {
    access: "public",
    contentType: sniffed,
    // Always the public store, never the private one.
    token: process.env.BLOB_READ_WRITE_TOKEN,
  });
  return NextResponse.json({ url: blob.url });
}
