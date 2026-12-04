"use client";

/**
 * Keeps inspection photos that haven't uploaded yet (IndexedDB) and unsaved edits
 * (localStorage) on the device, so closing the tab or losing signal doesn't lose them.
 * Every call is best-effort: private mode or blocked storage just means no backup.
 */

const DB_NAME = "inspection-offline";
const STORE = "photos";

export interface StoredPhoto {
  id: string;
  inspectionId: string;
  target: Record<string, unknown>;
  /** Set for a marked-up copy: the URL of the original photo. */
  markupOf?: string;
  blob: Blob;
  name: string;
  createdAt: number;
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const store = req.result.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("inspectionId", "inspectionId");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function savePendingPhoto(photo: StoredPhoto) {
  return withStore("readwrite", (s) => s.put(photo));
}

export function deletePendingPhoto(id: string) {
  return withStore("readwrite", (s) => s.delete(id));
}

export async function listPendingPhotos(inspectionId: string): Promise<StoredPhoto[]> {
  const rows = await withStore<StoredPhoto[]>("readonly", (s) =>
    s.index("inspectionId").getAll(inspectionId)
  );
  return (rows ?? []).sort((a, b) => a.createdAt - b.createdAt);
}

/** Every photo still waiting to upload on this phone, for all inspections. */
export async function listAllPendingPhotos(): Promise<StoredPhoto[]> {
  const rows = await withStore<StoredPhoto[]>("readonly", (s) => s.getAll());
  return (rows ?? []).sort((a, b) => a.createdAt - b.createdAt);
}

const DRAFT_PREFIX = "inspection-draft:";
const draftKey = (inspectionId: string) => `${DRAFT_PREFIX}${inspectionId}`;

/** Inspections with edits on this phone that the server hasn't got yet. */
export function listUnsyncedDraftIds(): string[] {
  const ids: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(DRAFT_PREFIX)) continue;
      const id = key.slice(DRAFT_PREFIX.length);
      if (loadDraft(id)?.synced === false) ids.push(id);
    }
  } catch {
    // storage blocked
  }
  return ids;
}

export interface LocalCopy<T> {
  /** When this copy was written (ms). */
  at: number;
  draft: T;
  /** False while it holds edits the server hasn't got yet. */
  synced: boolean;
}

/**
 * The latest version of the inspection on this phone. Kept after a successful save
 * too, because an offline reload serves the page from the service worker cache,
 * which can be older than what was typed since.
 */
export function saveDraft(inspectionId: string, draft: unknown, synced = false, at = Date.now()) {
  try {
    localStorage.setItem(draftKey(inspectionId), JSON.stringify({ at, draft, synced }));
  } catch {
    // storage full or blocked
  }
}

export function loadDraft<T>(inspectionId: string): LocalCopy<T> | null {
  try {
    const raw = localStorage.getItem(draftKey(inspectionId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalCopy<T>>;
    if (!parsed || typeof parsed.at !== "number" || !parsed.draft) return null;
    return { at: parsed.at, draft: parsed.draft, synced: parsed.synced ?? false };
  } catch {
    return null;
  }
}

export function clearDraft(inspectionId: string) {
  try {
    localStorage.removeItem(draftKey(inspectionId));
  } catch {
    // ignore
  }
}

const MAX_EDGE = 1600;

/**
 * Re-encode a photo as a JPEG no larger than 1600px on its longest side.
 * Phone photos drop from ~4MB to ~300KB, which uploads far better on weak signal
 * and lets the PDF embed them. Falls back to the original if the browser can't decode it.
 */
export async function compressPhoto(file: Blob): Promise<Blob> {
  // Re-encoding through a canvas also drops EXIF, including the phone's GPS position.
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.82));
    return blob && blob.size > 0 ? blob : file;
  } catch {
    return file;
  }
}
