import { NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { requireStaffSession } from "@/lib/auth/server";
import { addPropertyImage, countPropertyImages, propertyBelongsToAgency } from "@/lib/db/queries";
import { PRIVATE_FILE_TYPES, sniffDocumentType } from "@/lib/storage/private-files";
import { syncPropertyToPortals } from "@/lib/portals/sync-worker";

export async function POST(request: Request) {
  const session = await requireStaffSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File;
    const propertyId = formData.get("property_id") as string;

    if (!file || !propertyId) {
      return NextResponse.json({ error: "Missing file or property_id" }, { status: 400 });
    }

    if (!(await propertyBelongsToAgency(propertyId))) {
      return NextResponse.json({ error: "Property not found" }, { status: 404 });
    }
    if (file.size > 4 * 1024 * 1024) {
      return NextResponse.json({ error: "That photo is too big. The limit is 4 MB." }, { status: 413 });
    }
    // Listing photos are public, so only real images: never HTML, SVG or scripts.
    const bytes = new Uint8Array(await file.arrayBuffer());
    const sniffed = sniffDocumentType(bytes);
    if (!sniffed || !["image/jpeg", "image/png", "image/webp"].includes(sniffed)) {
      return NextResponse.json({ error: "Upload a JPEG, PNG or WebP photo." }, { status: 400 });
    }
    const ext = PRIVATE_FILE_TYPES[sniffed];
    const pathname = `properties/${propertyId}/${Date.now()}.${ext}`;

    let publicUrl: string;

    if (!process.env.BLOB_READ_WRITE_TOKEN && process.env.VERCEL) {
      // Vercel's filesystem doesn't persist, so the local fallback would lose the photo.
      console.error("BLOB_READ_WRITE_TOKEN is not set; property photo uploads are disabled");
      return NextResponse.json({ error: "Photo storage is not configured" }, { status: 500 });
    }

    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const blob = await put(pathname, Buffer.from(bytes), {
        access: "public",
        contentType: sniffed,
        // Always the public store, never the private one.
        token: process.env.BLOB_READ_WRITE_TOKEN,
      });
      publicUrl = blob.url;
    } else {
      // Local dev fallback: store in public/uploads
      const { writeFile, mkdir } = await import("fs/promises");
      const { join } = await import("path");
      const dir = join(process.cwd(), "public", "uploads", propertyId);
      await mkdir(dir, { recursive: true });
      const filename = `${Date.now()}.${ext}`;
      const buffer = Buffer.from(bytes);
      await writeFile(join(dir, filename), buffer);
      publicUrl = `/uploads/${propertyId}/${filename}`;
    }

    const count = await countPropertyImages(propertyId);
    await addPropertyImage({
      propertyId,
      url: publicUrl,
      sortOrder: count,
      isPrimary: count === 0,
    });

    await syncPropertyToPortals(propertyId, "send");

    return NextResponse.json({ url: publicUrl });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
