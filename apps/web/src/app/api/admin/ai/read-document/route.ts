import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/api-auth";
import { parseJsonBody } from "@/lib/api-validation";
import { readCertificate, readContractorDocument } from "@/lib/ai/document-reading";

const jsonSchema = z.object({
  document_id: z.string().uuid(),
  fresh: z.boolean().optional(),
});

/**
 * Suggest form values from a document. Nothing is saved to the record here:
 * staff check the values and save them themselves.
 *  - multipart (file, type): a certificate being added on Compliance
 *  - JSON { document_id }: a quote or invoice already on a repair
 */
export async function POST(request: Request) {
  const { error } = await requireAdminApi();
  if (error) return error;

  if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) return NextResponse.json({ error: "Pick a file first." }, { status: 400 });
    const result = await readCertificate({
      bytes: new Uint8Array(await file.arrayBuffer()),
      filename: file.name,
      mediaType: file.type,
      selectedType: form.get("type") ? String(form.get("type")) : null,
    });
    return result.ok
      ? NextResponse.json({ suggestion: result.suggestion })
      : NextResponse.json({ error: result.error }, { status: result.status });
  }

  const parsed = await parseJsonBody(request, jsonSchema);
  if (parsed.error) return parsed.error;
  const result = await readContractorDocument(parsed.data.document_id, { fresh: parsed.data.fresh });
  return result.ok
    ? NextResponse.json({ suggestion: result.suggestion })
    : NextResponse.json({ error: result.error }, { status: result.status });
}
