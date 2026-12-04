"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CloudOff } from "lucide-react";
import { parseInspectionReport, withNames } from "@/lib/inspections/report";
import {
  clearDraft,
  compressPhoto,
  deletePendingPhoto,
  listAllPendingPhotos,
  listUnsyncedDraftIds,
  loadDraft,
  saveDraft,
} from "@/lib/inspections/offline-store";
import { withMarkup, withPhoto, type InspectionDraft, type PhotoTarget } from "./use-inspection-sync";

interface Pending {
  id: string;
  edits: boolean;
  photos: number;
}

const OPEN_INSPECTION = /^\/inspections\/([0-9a-f-]{36})/i;

/**
 * Sends inspection work left on this phone (edits and photos) from any staff page,
 * not just the inspection itself, and says so while anything is still waiting.
 * Phones don't allow true background sending from a web app, so this runs whenever
 * the app is open: on load, when signal returns, when the app comes back to the
 * front, and every 30 seconds while something is waiting.
 */
export function PendingInspectionSync() {
  const pathname = usePathname();
  const openId = pathname.match(OPEN_INSPECTION)?.[1] ?? null;
  const [pending, setPending] = useState<Pending[]>([]);
  const [online, setOnline] = useState(true);
  const running = useRef(false);
  const openRef = useRef(openId);
  openRef.current = openId;

  const scan = useCallback(async () => {
    const drafts = new Set(listUnsyncedDraftIds());
    const photos = await listAllPendingPhotos();
    const ids = new Set([...drafts, ...photos.map((p) => p.inspectionId)]);
    setPending(
      [...ids].map((id) => ({ id, edits: drafts.has(id), photos: photos.filter((p) => p.inspectionId === id).length }))
    );
  }, []);

  const send = useCallback(async () => {
    if (running.current || !navigator.onLine) return;
    running.current = true;
    try {
      for (const id of listUnsyncedDraftIds()) {
        if (id === openRef.current) continue;
        const local = loadDraft<InspectionDraft>(id);
        if (!local || local.synced) continue;
        const draft = { ...local.draft, report: withNames(parseInspectionReport(local.draft.report)) };
        const res = await fetch(`/api/admin/inspections/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(draft),
        }).catch(() => null);
        if (!res) return; // signal dropped: try again later
        if (res.status === 404) {
          clearDraft(id); // the inspection was deleted
          continue;
        }
        if (!res.ok) continue;
        const body = (await res.json().catch(() => ({}))) as { savedAt?: number };
        saveDraft(id, draft, true, body.savedAt);
      }

      // Photos after edits, so a saved report can't drop a photo the server just added.
      for (const photo of await listAllPendingPhotos()) {
        if (photo.inspectionId === openRef.current) continue;
        const target = photo.target as PhotoTarget;
        const file = await compressPhoto(photo.blob);
        const form = new FormData();
        form.set("file", file, file.type === "image/jpeg" ? "photo.jpg" : "photo");
        form.set("target", target.kind);
        form.set("taken_at", new Date(photo.createdAt).toISOString());
        if (photo.markupOf) form.set("markup_of", photo.markupOf);
        if ("room" in target) form.set("room", String(target.room));
        if (target.kind === "element") form.set("element", String(target.element));
        if (target.kind === "meter") form.set("meter", String(target.meter));
        const res = await fetch(`/api/admin/inspections/${photo.inspectionId}`, { method: "PATCH", body: form }).catch(() => null);
        if (!res) return;
        const doc = (await res.json().catch(() => ({}))) as { url?: string };
        if (!res.ok || !doc.url) continue; // leave it on the phone and keep showing it as waiting
        await deletePendingPhoto(photo.id);
        // Keep the phone's copy in step so reopening offline still shows the photo.
        const local = loadDraft<InspectionDraft>(photo.inspectionId);
        if (local) {
          const report = parseInspectionReport(local.draft.report);
          const next = photo.markupOf
            ? withMarkup(report, target, photo.markupOf, doc.url)
            : withPhoto(report, target, doc.url, new Date(photo.createdAt).toISOString());
          saveDraft(photo.inspectionId, { ...local.draft, report: next }, local.synced);
        }
      }
    } finally {
      running.current = false;
      await scan();
    }
  }, [scan]);

  useEffect(() => {
    setOnline(navigator.onLine);
    void scan().then(() => send());
    const up = () => {
      setOnline(true);
      void send();
    };
    const down = () => setOnline(false);
    const onShow = () => {
      if (document.visibilityState !== "visible") return;
      setOnline(navigator.onLine);
      void scan().then(() => send());
    };
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [scan, send]);

  // Leaving an inspection page hands its leftovers to this sender; re-check on every page change.
  useEffect(() => {
    void scan().then(() => send());
  }, [pathname, scan, send]);

  const waiting = pending.filter((p) => p.id !== openId);
  useEffect(() => {
    if (!waiting.length) return;
    const timer = setInterval(() => void send(), 30_000);
    return () => clearInterval(timer);
  }, [waiting.length, send]);

  if (!waiting.length) return null;
  const photos = waiting.reduce((n, p) => n + p.photos, 0);
  return (
    <div role="status" className="mb-4 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
      <CloudOff className="mt-0.5 h-4 w-4 shrink-0" />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">
          {waiting.length === 1 ? "An inspection has" : `${waiting.length} inspections have`} work on this phone the office can&apos;t see yet
        </span>
        {photos ? ` (${photos} photo${photos === 1 ? "" : "s"})` : ""}.{" "}
        {online ? "Sending now. Keep the app open." : "It will send when you have signal. Keep the app open then."}{" "}
        <Link href={`/inspections/${waiting[0]!.id}`} className="font-medium underline">
          Open it
        </Link>
      </p>
    </div>
  );
}
