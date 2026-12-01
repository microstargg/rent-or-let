import { randomUUID } from "crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { agencyEq, ensureAgency } from "@/lib/db/agency-scope";
import { documents } from "@/lib/db/schema";
import { createDocument } from "@/lib/db/queries/compliance";
import { PRIVATE_FILE_TYPES, readPrivateFile, savePrivateFile, sniffDocumentType } from "./private-files";

/**
 * Certificates, inspection photos and repair photos/files hold personal data, so
 * they go to private storage and are only served by /api/files/<id>, which checks
 * who is asking. Their documents.url is that route.
 */
export const PRIVATE_FILE_PREFIX = "/api/files/";

export function privateFileUrl(documentId: string): string {
  return `${PRIVATE_FILE_PREFIX}${documentId}`;
}

export function privateDocumentId(url: string | null | undefined): string | null {
  if (!url?.startsWith(PRIVATE_FILE_PREFIX)) return null;
  const id = url.slice(PRIVATE_FILE_PREFIX.length).split(/[?#/]/)[0];
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

export class UploadTypeError extends Error {}

/** Saves the file privately and records it as a document. Only PDFs and photos are accepted. */
export async function savePrivateDocument(opts: {
  branchId: string;
  entityType: string;
  entityId: string;
  kind: string;
  filename: string;
  bytes: Uint8Array;
  /** Folder in storage, e.g. "compliance/<propertyId>". */
  folder: string;
}) {
  const contentType = sniffDocumentType(opts.bytes);
  if (!contentType) throw new UploadTypeError("Upload a PDF or a photo (JPEG, PNG, WebP or HEIC).");
  const id = randomUUID();
  const saved = await savePrivateFile({
    pathname: `${opts.folder}/${id}.${PRIVATE_FILE_TYPES[contentType]}`,
    bytes: opts.bytes,
    contentType,
  });
  return createDocument({
    id,
    branchId: opts.branchId,
    entityType: opts.entityType,
    entityId: opts.entityId,
    kind: opts.kind,
    url: privateFileUrl(id),
    filename: opts.filename,
    meta: { storage_key: saved.key, sha256: saved.sha256, size: saved.size, content_type: contentType },
  });
}

export async function getPrivateDocument(documentId: string) {
  await ensureAgency();
  const [doc] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, documentId), agencyEq(documents.agencyId)))
    .limit(1);
  return doc ?? null;
}

/** The bytes behind a private document URL (for PDFs and AI reading, server side only). */
export async function readPrivateDocumentUrl(url: string): Promise<Uint8Array | null> {
  const id = privateDocumentId(url);
  if (!id) return null;
  const doc = await getPrivateDocument(id);
  const key = (doc?.meta as { storage_key?: string } | null)?.storage_key;
  if (!key) return null;
  const file = await readPrivateFile(key);
  return file?.bytes ?? null;
}
