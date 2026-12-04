"use client";

import { useState } from "react";
import { PenLine, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { MarkupEditor } from "./markup-editor";
import { Input } from "@/components/ui/input";
import type { InspectionReport, PhotoNote } from "@/lib/inspections/report";
import type { InspectionSync, PhotoTarget } from "./use-inspection-sync";

/** Read the photo list and notes for a target. */
export function photosAt(report: InspectionReport, target: PhotoTarget): { urls: string[]; notes: Record<string, PhotoNote> } {
  if (target.kind === "meter") {
    const url = report.meters[target.meter]?.photoUrl;
    return { urls: url ? [url] : [], notes: {} };
  }
  const room = report.rooms[target.room];
  if (!room) return { urls: [], notes: {} };
  if (target.kind === "room") return { urls: room.photoUrls, notes: room.photoNotes };
  const el = room.elements[target.element];
  return el ? { urls: el.photoUrls, notes: el.photoNotes } : { urls: [], notes: {} };
}

/** Change the photo list and notes for a target. */
export function updatePhotos(
  report: InspectionReport,
  target: PhotoTarget,
  fn: (p: { urls: string[]; notes: Record<string, PhotoNote> }) => { urls: string[]; notes: Record<string, PhotoNote> }
): InspectionReport {
  if (target.kind === "meter") {
    return {
      ...report,
      meters: report.meters.map((m, i) => {
        if (i !== target.meter) return m;
        const next = fn({ urls: m.photoUrl ? [m.photoUrl] : [], notes: {} });
        return { ...m, photoUrl: next.urls[0] ?? "" };
      }),
    };
  }
  return {
    ...report,
    rooms: report.rooms.map((room, ri) => {
      if (ri !== target.room) return room;
      if (target.kind === "room") {
        const next = fn({ urls: room.photoUrls, notes: room.photoNotes });
        return { ...room, photoUrls: next.urls, photoNotes: next.notes };
      }
      return {
        ...room,
        elements: room.elements.map((el, ei) => {
          if (ei !== target.element) return el;
          const next = fn({ urls: el.photoUrls, notes: el.photoNotes });
          return { ...el, photoUrls: next.urls, photoNotes: next.notes };
        }),
      };
    }),
  };
}

export function PhotoViewer({
  sync,
  target,
  url,
  onClose,
  extraActions,
}: {
  sync: InspectionSync;
  target: PhotoTarget;
  url: string;
  onClose: () => void;
  extraActions?: React.ReactNode;
}) {
  const { notes } = photosAt(sync.report, target);
  const note = notes[url];
  const pendingMark = sync.queue.find((q) => q.markupOf === url);
  const markedSrc = pendingMark?.preview ?? note?.markedUrl;
  const [showMarked, setShowMarked] = useState(true);
  const [marking, setMarking] = useState(false);
  const shown = showMarked && markedSrc ? markedSrc : url;

  function setCaption(caption: string) {
    sync.edit((r) =>
      updatePhotos(r, target, (p) => ({ urls: p.urls, notes: { ...p.notes, [url]: { ...(p.notes[url] ?? {}), caption } } }))
    );
  }

  function remove() {
    if (!window.confirm("Remove this photo from the report?")) return;
    sync.edit((r) =>
      updatePhotos(r, target, (p) => {
        const notes = { ...p.notes };
        delete notes[url];
        return { urls: p.urls.filter((u) => u !== url), notes };
      })
    );
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black text-white" role="dialog" aria-label="Photo">
      <div className="flex items-center justify-between px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        <button type="button" onClick={onClose} aria-label="Close photo" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10">
          <X className="h-5 w-5" />
        </button>
        <span className="text-xs text-white/80">
          {note?.takenAt ? `Taken ${new Date(note.takenAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}` : ""}
        </span>
        <button type="button" onClick={remove} aria-label="Remove photo" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-red-300">
          <Trash2 className="h-5 w-5" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={shown} alt={note?.caption || "Inspection photo"} className="max-h-full max-w-full object-contain" />
      </div>
      <div className="space-y-2 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {target.kind !== "meter" && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMarking(true)}
              className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-black"
            >
              <PenLine className="h-4 w-4" /> {markedSrc ? "Mark up again" : "Mark up"}
            </button>
            {markedSrc && (
              <div className="flex rounded-full bg-white/10 p-1 text-xs font-semibold">
                <button type="button" onClick={() => setShowMarked(true)} className={cn("min-h-9 rounded-full px-3", showMarked && "bg-white text-black")}>
                  Marked
                </button>
                <button type="button" onClick={() => setShowMarked(false)} className={cn("min-h-9 rounded-full px-3", !showMarked && "bg-white text-black")}>
                  Original
                </button>
              </div>
            )}
            {pendingMark && <span className="text-xs text-white/80">Saving copy…</span>}
          </div>
        )}
        {target.kind !== "meter" && (
          <Input
            aria-label="Caption"
            placeholder="Add a caption (optional)"
            className="min-h-11 border-white/30 bg-white/10 text-base text-white placeholder:text-white/60"
            value={note?.caption ?? ""}
            maxLength={200}
            onChange={(e) => setCaption(e.target.value)}
          />
        )}
        {extraActions}
      </div>
      {marking && (
        <MarkupEditor
          src={url}
          onClose={() => setMarking(false)}
          onSave={(blob) => {
            sync.enqueueMarkup(target, blob, url);
            setShowMarked(true);
            setMarking(false);
          }}
        />
      )}
    </div>
  );
}
