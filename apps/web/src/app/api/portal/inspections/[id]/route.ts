import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRenterSession } from "@/lib/auth/server";
import { parseJsonBody } from "@/lib/api-validation";
import { getInspectionForRenter, hashReport, newId, updateInspectionSignoff } from "@/lib/db/queries/inspection-signoff";
import { logActivity } from "@/lib/db/queries/activity";
import { notifyStaff } from "@/lib/db/queries/notifications";
import { PRIVATE_FILE_MAX_BYTES } from "@/lib/storage/private-files";
import { privateDocumentId, savePrivateDocument, UploadTypeError } from "@/lib/storage/uploads";
import { requestInfo } from "@/lib/request-info";
import { isRateLimited, tooManyRequests } from "@/lib/rate-limit";

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("comment"),
    room: z.string().max(120).optional(),
    element: z.string().max(120).optional(),
    text: z.string().trim().min(2).max(2000),
    photo_urls: z.array(z.string()).max(6).default([]),
  }),
  z.object({
    action: z.literal("sign"),
    name: z.string().trim().min(2).max(120),
    agree: z.literal(true),
  }),
]);

/** Tenant review of a shared inspection report: comments (with photos) and signing. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireRenterSession();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const { renterId } = ctx.profile.profile;
  const renterName = `${ctx.profile.renter.firstName} ${ctx.profile.renter.lastName}`.trim();
  const row = await getInspectionForRenter(id, renterId);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (await isRateLimited(request, "inspection-review", { limit: 40, windowSeconds: 3600 })) return tooManyRequests();

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file") as File | null;
    if (!file) return NextResponse.json({ error: "Missing photo" }, { status: 400 });
    if (!file.type.startsWith("image/")) return NextResponse.json({ error: "Photos only" }, { status: 400 });
    if (file.size > PRIVATE_FILE_MAX_BYTES) return NextResponse.json({ error: "That photo is too big. The limit is 4 MB." }, { status: 413 });
    try {
      const doc = await savePrivateDocument({
        branchId: row.inspection.branchId,
        entityType: "inspection",
        entityId: id,
        kind: "tenant_photo",
        filename: file.name || "photo.jpg",
        bytes: new Uint8Array(await file.arrayBuffer()),
        folder: `inspections/${id}/tenant`,
      });
      return NextResponse.json({ url: doc.url });
    } catch (err) {
      if (err instanceof UploadTypeError) return NextResponse.json({ error: err.message }, { status: 400 });
      throw err;
    }
  }

  const parsed = await parseJsonBody(request, bodySchema);
  if (parsed.error) return parsed.error;
  const body = parsed.data;
  const base = {
    entityType: "inspection",
    entityId: id,
    propertyId: row.inspection.propertyId,
    tenancyId: row.inspection.tenancyId,
    branchId: row.inspection.branchId,
  };

  if (body.action === "comment") {
    // Only photos this tenant uploaded to this report.
    const photoUrls = body.photo_urls.filter((u) => Boolean(privateDocumentId(u)));
    const signoff = await updateInspectionSignoff(id, (s) => ({
      ...s,
      comments: [
        ...s.comments,
        {
          id: newId(),
          renterId,
          name: renterName,
          room: body.room,
          element: body.element,
          text: body.text,
          photoUrls,
          createdAt: new Date().toISOString(),
          decision: null,
        },
      ],
    }));
    await logActivity({ id: renterId, name: renterName }, { ...base, action: "inspection_comment", summary: `Tenant comment on the report: ${body.text.slice(0, 80)}` });
    await notifyStaff("everyone", {
      type: "inspection_comment",
      title: `${renterName} commented on an inspection report`,
      body: row.propertyAddress,
      href: `/inspections/${id}`,
      dedupeKey: `inspection-comment:${id}:${Date.now()}`,
    }).catch(() => undefined);
    return NextResponse.json({ signoff });
  }

  const { ip, userAgent } = requestInfo(request);
  const signoff = await updateInspectionSignoff(id, (s, meta) => ({
    ...s,
    signatures: [
      ...s.signatures.filter((x) => !(x.role === "tenant" && x.renterId === renterId && x.method === "portal")),
      {
        id: newId(),
        role: "tenant",
        name: body.name,
        renterId,
        method: "portal",
        signedAt: new Date().toISOString(),
        reportHash: hashReport(meta),
        ip: ip ?? undefined,
        userAgent: userAgent ?? undefined,
      },
    ],
  }));
  await logActivity({ id: renterId, name: renterName }, { ...base, action: "inspection_signed", summary: `Report signed by ${body.name} in the tenant portal` });
  return NextResponse.json({ signoff });
}
