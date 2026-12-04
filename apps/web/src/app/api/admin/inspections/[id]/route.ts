import { NextResponse } from "next/server";
import { PRIVATE_FILE_MAX_BYTES } from "@/lib/storage/private-files";
import { savePrivateDocument, UploadTypeError } from "@/lib/storage/uploads";
import { requireAdminApi } from "@/lib/api-auth";
import {
  getDefaultBranch,
  getInspectionById,
  saveInspectionReport,
  addInspectionPhoto,
} from "@/lib/db/queries";
import type { InspectionPhotoTarget } from "@/lib/db/queries/lifecycle";
import { inspectionReportSchema } from "@/lib/inspections/report";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdminApi();
  if (error) return error;
  const { id } = await params;
  const row = await getInspectionById(id);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(row);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAdminApi();
  if (error) return error;
  const { id } = await params;
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const branch = await getDefaultBranch();
    if (!branch) return NextResponse.json({ error: "No branch" }, { status: 400 });
    const existing = await getInspectionById(id);
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const form = await request.formData();
    const file = form.get("file") as File | null;
    if (!file) return NextResponse.json({ error: "Missing file" }, { status: 400 });
    if (!file.type.startsWith("image/")) {
      return NextResponse.json({ error: "Photos must be images" }, { status: 400 });
    }
    const target = parsePhotoTarget(form);
    if (file.size > PRIVATE_FILE_MAX_BYTES) {
      return NextResponse.json({ error: "That photo is too big. The limit is 4 MB." }, { status: 413 });
    }
    let doc;
    try {
      doc = await savePrivateDocument({
        branchId: branch.id,
        entityType: "inspection",
        entityId: existing.inspection.id,
        kind: "photo",
        filename: file.name,
        bytes: new Uint8Array(await file.arrayBuffer()),
        folder: `inspections/${existing.inspection.id}`,
      });
    } catch (err) {
      if (err instanceof UploadTypeError) return NextResponse.json({ error: err.message }, { status: 400 });
      throw err;
    }
    const url = doc.url;
    const takenAt = String(form.get("taken_at") ?? "");
    const markupOf = String(form.get("markup_of") ?? "") || undefined;
    const report = target
      ? await addInspectionPhoto(id, target, url, {
          takenAt: /^\d{4}-\d\d-\d\dT/.test(takenAt) ? takenAt : undefined,
          markupOf,
        })
      : null;
    return NextResponse.json({ ...doc, report });
  }

  const body = await request.json();
  const report = body.report ? inspectionReportSchema.parse(body.report) : undefined;
  if (!report) return NextResponse.json({ error: "report required" }, { status: 400 });
  const row = await saveInspectionReport(id, {
    report,
    notes: body.notes,
    summary: body.summary,
    complete: Boolean(body.complete),
  });
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ...row, savedAt: Date.now() });
}

function parsePhotoTarget(form: FormData): InspectionPhotoTarget | null {
  const kind = form.get("target");
  const num = (key: string) => {
    const n = Number(form.get(key));
    return Number.isInteger(n) && n >= 0 ? n : null;
  };
  const room = num("room");
  if (kind === "element" && room != null && num("element") != null) {
    return { kind, room, element: num("element")! };
  }
  if (kind === "room" && room != null) return { kind, room };
  if (kind === "meter" && num("meter") != null) return { kind, meter: num("meter")! };
  return null;
}
