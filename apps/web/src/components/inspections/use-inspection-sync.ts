"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { parseInspectionReport, withNames, type InspectionReport } from "@/lib/inspections/report";
import {
  clearDraft,
  compressPhoto,
  deletePendingPhoto,
  listPendingPhotos,
  loadDraft,
  saveDraft,
  savePendingPhoto,
} from "@/lib/inspections/offline-store";

export type PhotoTarget =
  | { kind: "element"; room: number; element: number }
  | { kind: "room"; room: number }
  | { kind: "meter"; meter: number };

export interface QueuedPhoto {
  id: string;
  target: PhotoTarget;
  file: Blob;
  preview: string;
  takenAt: string;
  /** A marked-up copy of this uploaded photo. */
  markupOf?: string;
  status: "waiting" | "uploading" | "failed";
  attempts: number;
}

export type SaveState = "idle" | "saving" | "saved" | "error";

export interface InspectionDraft {
  report: InspectionReport;
  notes: string;
  summary: string;
}

const AUTOSAVE_MS = 1500;
const MAX_ATTEMPTS = 3;

export function sameTarget(a: PhotoTarget, b: PhotoTarget) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Record a marked-up copy against the original photo. */
export function withMarkup(report: InspectionReport, target: PhotoTarget, originalUrl: string, markedUrl: string): InspectionReport {
  if (target.kind === "meter") return report;
  const mark = (notes: Record<string, { caption: string; takenAt?: string; markedUrl?: string }>) => ({
    ...notes,
    [originalUrl]: { ...(notes[originalUrl] ?? { caption: "" }), markedUrl },
  });
  return {
    ...report,
    rooms: report.rooms.map((room, ri) => {
      if (ri !== target.room) return room;
      if (target.kind === "room") return { ...room, photoNotes: mark(room.photoNotes) };
      return {
        ...room,
        elements: room.elements.map((el, ei) => (ei === target.element ? { ...el, photoNotes: mark(el.photoNotes) } : el)),
      };
    }),
  };
}

/** Put an uploaded photo's URL into the report where the photo was taken. */
export function withPhoto(report: InspectionReport, target: PhotoTarget, url: string, takenAt?: string): InspectionReport {
  if (target.kind === "meter") {
    return { ...report, meters: report.meters.map((m, i) => (i === target.meter ? { ...m, photoUrl: url } : m)) };
  }
  const note = { caption: "", ...(takenAt ? { takenAt } : {}) };
  return {
    ...report,
    rooms: report.rooms.map((room, ri) => {
      if (ri !== target.room) return room;
      if (target.kind === "room") {
        if (room.photoUrls.includes(url)) return room;
        return { ...room, photoUrls: [...room.photoUrls, url], photoNotes: { ...room.photoNotes, [url]: note } };
      }
      return {
        ...room,
        elements: room.elements.map((el, ei) =>
          ei !== target.element || el.photoUrls.includes(url)
            ? el
            : { ...el, photoUrls: [...el.photoUrls, url], photoNotes: { ...el.photoNotes, [url]: note } }
        ),
      };
    }),
  };
}

/**
 * State and syncing for one inspection on a phone: every edit is kept on the
 * device straight away, saved to the server shortly after, and photos upload one
 * at a time in the background, waiting out lost signal.
 */
export function useInspectionSync({
  inspectionId,
  initial,
  renderedAt,
}: {
  inspectionId: string;
  initial: InspectionDraft;
  /** Server time the page was rendered (ms). A newer synced copy on the phone wins. */
  renderedAt: number;
}) {
  const [report, setReport] = useState<InspectionReport>(initial.report);
  const [notes, setNotesState] = useState(initial.notes);
  const [summary, setSummaryState] = useState(initial.summary);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [dirty, setDirty] = useState(false);
  const [queue, setQueue] = useState<QueuedPhoto[]>([]);
  const [online, setOnline] = useState(true);
  const [restored, setRestored] = useState(false);

  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const latest = useRef<InspectionDraft>({ report, notes, summary });
  latest.current = { report, notes, summary };
  // Bumped on every edit so a save that finishes after a newer edit doesn't mark it saved.
  const version = useRef(0);

  const save = useCallback(
    async (complete = false) => {
      setSaveState("saving");
      const savingVersion = version.current;
      const draft = latest.current;
      try {
        const res = await fetch(`/api/admin/inspections/${inspectionId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...draft, report: withNames(draft.report), complete }),
        });
        if (!res.ok) throw new Error("save failed");
        const body = (await res.json().catch(() => ({}))) as { savedAt?: number };
        setSaveState("saved");
        if (version.current === savingVersion) {
          setDirty(false);
          saveDraft(inspectionId, draft, true, body.savedAt);
        }
        return true;
      } catch {
        setSaveState("error");
        return false;
      }
    },
    [inspectionId]
  );

  // Back every edit up on the device straight away, then autosave shortly after the last one.
  useEffect(() => {
    if (!dirty) return;
    version.current += 1;
    saveDraft(inspectionId, latest.current, false);
    if (!online) return;
    const timer = setTimeout(() => void save(), AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [dirty, report, notes, summary, save, online, inspectionId]);

  // Pick up anything left on this device: unsaved edits, or a copy newer than this (cached) page.
  useEffect(() => {
    const local = loadDraft<InspectionDraft>(inspectionId);
    if (local && (!local.synced || local.at > renderedAt)) {
      setReport(parseInspectionReport(local.draft.report));
      setNotesState(local.draft.notes ?? "");
      setSummaryState(local.draft.summary ?? "");
      if (!local.synced) {
        setDirty(true);
        setRestored(true);
      }
    }
    void listPendingPhotos(inspectionId).then((stored) => {
      if (!stored.length) return;
      setQueue((q) => [
        ...q,
        ...stored
          .filter((p) => !q.some((x) => x.id === p.id))
          .map((p) => ({
            id: p.id,
            target: p.target as PhotoTarget,
            file: p.blob,
            preview: URL.createObjectURL(p.blob),
            takenAt: new Date(p.createdAt).toISOString(),
            markupOf: p.markupOf,
            status: "waiting" as const,
            attempts: 0,
          })),
      ]);
    });
  }, [inspectionId, renderedAt]);

  // Pause while offline; when signal returns, retry failed photos and save pending edits.
  useEffect(() => {
    setOnline(navigator.onLine);
    const up = () => {
      setOnline(true);
      setQueue((q) => q.map((x) => (x.status === "failed" ? { ...x, status: "waiting", attempts: 0 } : x)));
    };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);

  // A save that failed with signal (one bar, a server blip) tries again every 10 seconds.
  useEffect(() => {
    if (saveState !== "error" || !dirty || !online) return;
    const timer = setTimeout(() => void save(), 10_000);
    return () => clearTimeout(timer);
  }, [saveState, dirty, online, save]);

  // Coming back to the app (phone unlocked, switched back): send anything waiting.
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState !== "visible") return;
      setOnline(navigator.onLine);
      if (!navigator.onLine) return;
      setQueue((q) => q.map((x) => (x.status === "failed" ? { ...x, status: "waiting", attempts: 0 } : x)));
      if (dirtyRef.current) void save();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [save]);

  useEffect(() => {
    if (!dirty && !queue.length) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, queue.length]);

  const edit = useCallback((updater: (current: InspectionReport) => InspectionReport) => {
    setReport(updater);
    setDirty(true);
  }, []);

  const setNotes = useCallback((value: string) => {
    setNotesState(value);
    setDirty(true);
  }, []);

  const setSummary = useCallback((value: string) => {
    setSummaryState(value);
    setDirty(true);
  }, []);

  const enqueue = useCallback(
    (target: PhotoTarget, files: Iterable<Blob> | null | undefined) => {
      if (!files) return;
      const now = Date.now();
      const items: QueuedPhoto[] = Array.from(files).map((file, i) => ({
        id: `${now}-${i}-${Math.random().toString(36).slice(2)}`,
        target,
        file,
        preview: URL.createObjectURL(file),
        takenAt: new Date(now).toISOString(),
        status: "waiting",
        attempts: 0,
      }));
      if (!items.length) return;
      setQueue((q) => [...q, ...items]);
      for (const item of items) {
        void savePendingPhoto({
          id: item.id,
          inspectionId,
          target: item.target,
          blob: item.file,
          name: "photo.jpg",
          createdAt: now,
        });
      }
    },
    [inspectionId]
  );

  /** Queue a marked-up copy of an uploaded photo. */
  const enqueueMarkup = useCallback(
    (target: PhotoTarget, blob: Blob, originalUrl: string) => {
      const now = Date.now();
      const item: QueuedPhoto = {
        id: `${now}-m-${Math.random().toString(36).slice(2)}`,
        target,
        file: blob,
        preview: URL.createObjectURL(blob),
        takenAt: new Date(now).toISOString(),
        markupOf: originalUrl,
        status: "waiting",
        attempts: 0,
      };
      setQueue((q) => [...q, item]);
      void savePendingPhoto({
        id: item.id,
        inspectionId,
        target,
        markupOf: originalUrl,
        blob,
        name: "marked.jpg",
        createdAt: now,
      });
    },
    [inspectionId]
  );

  // One upload at a time, retrying with backoff, so a weak signal doesn't drop photos.
  const active = queue.find((q) => q.status === "uploading");
  const next = queue.find((q) => q.status === "waiting");
  useEffect(() => {
    if (active || !next || !online) return;
    const item = next;
    setQueue((q) => q.map((x) => (x.id === item.id ? { ...x, status: "uploading" } : x)));
    void (async () => {
      const delay = item.attempts ? 1000 * 2 ** (item.attempts - 1) : 0;
      if (delay) await new Promise((r) => setTimeout(r, delay));
      try {
        const photo = await compressPhoto(item.file);
        const form = new FormData();
        form.set("file", photo, photo.type === "image/jpeg" ? "photo.jpg" : "photo");
        form.set("target", item.target.kind);
        form.set("taken_at", item.takenAt);
        if (item.markupOf) form.set("markup_of", item.markupOf);
        if ("room" in item.target) form.set("room", String(item.target.room));
        if (item.target.kind === "element") form.set("element", String(item.target.element));
        if (item.target.kind === "meter") form.set("meter", String(item.target.meter));
        const res = await fetch(`/api/admin/inspections/${inspectionId}`, { method: "PATCH", body: form });
        const doc = await res.json().catch(() => ({}));
        if (!res.ok || !doc.url) throw new Error(doc.error ?? "upload failed");
        // Server already stored it; mirror locally so the next autosave keeps it.
        setReport((current) =>
          item.markupOf
            ? withMarkup(current, item.target, item.markupOf, doc.url)
            : withPhoto(current, item.target, doc.url, item.takenAt)
        );
        setDirty(true);
        void deletePendingPhoto(item.id);
        URL.revokeObjectURL(item.preview);
        setQueue((q) => q.filter((x) => x.id !== item.id));
      } catch {
        // Dropped signal isn't the photo's fault: wait for "online" instead of using up retries.
        const attempts = navigator.onLine ? item.attempts + 1 : item.attempts;
        setQueue((q) =>
          q.map((x) =>
            x.id === item.id ? { ...x, attempts, status: attempts >= MAX_ATTEMPTS ? "failed" : "waiting" } : x
          )
        );
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, next?.id, online]);

  const retry = useCallback((id: string) => {
    setQueue((q) => q.map((x) => (x.id === id ? { ...x, status: "waiting", attempts: 0 } : x)));
  }, []);

  const discard = useCallback((id: string) => {
    setQueue((q) => {
      const item = q.find((x) => x.id === id);
      if (item) URL.revokeObjectURL(item.preview);
      void deletePendingPhoto(id);
      return q.filter((x) => x.id !== id);
    });
  }, []);

  const pendingFor = useCallback(
    (target: PhotoTarget) => queue.filter((q) => !q.markupOf && sameTarget(q.target, target)),
    [queue]
  );

  const discardLocal = useCallback(() => {
    clearDraft(inspectionId);
    window.location.reload();
  }, [inspectionId]);

  return {
    report,
    notes,
    summary,
    edit,
    setNotes,
    setSummary,
    save,
    saveState,
    dirty,
    online,
    queue,
    enqueue,
    enqueueMarkup,
    retry,
    discard,
    pendingFor,
    restored,
    discardLocal,
    uploadsBusy: queue.some((q) => q.status !== "failed"),
    failedCount: queue.filter((q) => q.status === "failed").length,
  };
}

export type InspectionSync = ReturnType<typeof useInspectionSync>;
