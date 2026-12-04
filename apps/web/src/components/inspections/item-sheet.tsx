"use client";

import { useEffect, useRef } from "react";
import { ChevronLeft, Trash2 } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import {
  CLEANLINESS,
  CLEANLINESS_LABELS,
  CONDITION_LABELS,
  ELEMENT_CONDITIONS,
  FLAG_LABELS,
  FLAG_TYPES,
  RESPONSIBLE,
  RESPONSIBLE_LABELS,
  type FlagType,
  type InspectionElement,
} from "@/lib/inspections/report";
import { conditionLabel } from "@/lib/inspections/compare";
import type { InspectionSync, PhotoTarget } from "./use-inspection-sync";
import { appendNote, Chip, MicButton, PhotoButtons, PhotoStrip, SheetHeader } from "./parts";

/**
 * Bottom sheet for one item: condition, cleanliness, quick notes, dictation and
 * photos, all within thumb reach. "Next" saves and moves on without closing.
 */
export function ItemSheet({
  sync,
  room,
  element,
  baseline,
  phrases,
  position,
  onClose,
  onNext,
  onPrev,
  onCamera,
  onOpenPhoto,
  onRemove,
}: {
  sync: InspectionSync;
  room: number;
  element: number;
  baseline?: InspectionElement;
  phrases: string[];
  position: { index: number; total: number; roomName: string };
  onClose: () => void;
  onNext: () => void;
  onPrev: () => void;
  onCamera: (target: PhotoTarget, title: string) => void;
  onOpenPhoto: (target: PhotoTarget, url: string) => void;
  onRemove: () => void;
}) {
  const el = sync.report.rooms[room]?.elements[element];
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [room, element]);

  if (!el) return null;
  const target: PhotoTarget = { kind: "element", room, element };

  function update(patch: Partial<InspectionElement>) {
    sync.edit((current) => ({
      ...current,
      rooms: current.rooms.map((r, ri) =>
        ri !== room
          ? r
          : { ...r, elements: r.elements.map((e, ei) => (ei === element ? { ...e, ...patch, checked: true } : e)) }
      ),
    }));
  }

  const isLast = position.index >= position.total - 1;

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end" role="dialog" aria-label={el.name}>
      <button type="button" aria-label="Close" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative mx-auto flex max-h-[88vh] w-full max-w-2xl flex-col rounded-t-2xl bg-background shadow-2xl md:mb-4 md:rounded-2xl">
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted-foreground/30" />
        <div className="px-4 pt-1">
          <SheetHeader
            title={
              <input
                aria-label="Item name"
                className="w-full rounded-md bg-transparent py-1 font-semibold outline-none focus:bg-muted/60 focus:px-1"
                value={el.name}
                onChange={(e) => update({ name: e.target.value })}
              />
            }
            sub={`${position.roomName} · item ${position.index + 1} of ${position.total}`}
            onClose={onClose}
          />
        </div>

        <div ref={scroller} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
          {baseline && (
            <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
              At check-in: <span className="font-medium capitalize text-foreground">{conditionLabel(baseline.condition)}</span>
              {baseline.cleanliness ? ` · ${CLEANLINESS_LABELS[baseline.cleanliness]}` : ""}
              {baseline.notes ? ` · ${baseline.notes}` : ""}
            </p>
          )}

          <div>
            <p className="mb-1.5 text-xs font-semibold text-muted-foreground">Condition</p>
            <div className="flex flex-wrap gap-1.5">
              {ELEMENT_CONDITIONS.map((c) => (
                <Chip
                  key={c}
                  on={el.checked && el.condition === c}
                  tone={c === "damaged" || c === "missing" ? "danger" : c === "poor" ? "warn" : "primary"}
                  onClick={() => update({ condition: c })}
                >
                  {CONDITION_LABELS[c]}
                </Chip>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-semibold text-muted-foreground">Cleanliness</p>
            <div className="flex flex-wrap gap-1.5">
              {CLEANLINESS.map((c) => (
                <Chip
                  key={c}
                  on={el.cleanliness === c}
                  tone={c === "needs_cleaning" ? "warn" : "primary"}
                  onClick={() => update({ cleanliness: el.cleanliness === c ? null : c })}
                >
                  {CLEANLINESS_LABELS[c]}
                </Chip>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">Photos</p>
            <PhotoStrip
              sync={sync}
              target={target}
              urls={el.photoUrls}
              notes={el.photoNotes}
              onOpen={(url) => onOpenPhoto(target, url)}
            />
            <PhotoButtons
              onCamera={() => onCamera(target, `${position.roomName}: ${el.name}`)}
              onFiles={(files) => {
                sync.enqueue(target, files);
                update({});
              }}
            />
          </div>

          <div>
            <p className="mb-1.5 text-xs font-semibold text-muted-foreground">Notes</p>
            {phrases.length > 0 && (
              <div className="-mx-4 mb-2 flex gap-1.5 overflow-x-auto px-4 pb-1">
                {phrases.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => update({ notes: appendNote(el.notes, p) })}
                    className="min-h-9 shrink-0 rounded-full border bg-muted/40 px-3 text-sm"
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-start gap-2">
              <Textarea
                aria-label="Notes"
                rows={2}
                className="min-h-[4.5rem] flex-1 text-base"
                placeholder="What you see. Tap the mic on your keyboard to talk."
                value={el.notes}
                onChange={(e) => update({ notes: e.target.value })}
              />
              <MicButton onText={(t) => update({ notes: appendNote(el.notes, t) })} />
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-xs font-semibold text-muted-foreground">Action needed</p>
            <div className="flex flex-wrap gap-1.5">
              {FLAG_TYPES.map((f) => (
                <Chip
                  key={f}
                  on={el.flag?.type === f}
                  tone={f === "note" ? "primary" : f === "cleaning" ? "warn" : "danger"}
                  onClick={() =>
                    update({
                      flag:
                        el.flag?.type === f
                          ? el.flag.ticketId
                            ? el.flag
                            : null
                          : { ...(el.flag ?? {}), type: f, responsible: el.flag?.responsible ?? defaultResponsible(f) },
                    })
                  }
                >
                  {el.flag?.type === f ? "⚑ " : ""}
                  {FLAG_LABELS[f]}
                </Chip>
              ))}
            </div>
            {el.flag && el.flag.type !== "note" && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">Who&apos;s responsible</span>
                {RESPONSIBLE.map((r) => (
                  <Chip key={r} on={el.flag?.responsible === r} onClick={() => el.flag && update({ flag: { ...el.flag, responsible: r } })} className="min-h-9 px-2.5">
                    {RESPONSIBLE_LABELS[r]}
                  </Chip>
                ))}
              </div>
            )}
            {el.flag?.ticketId && (
              <a href={`/tickets/${el.flag.ticketId}`} className="mt-2 inline-block text-sm font-medium text-primary underline">
                Repair raised. Open it
              </a>
            )}
          </div>

          <button type="button" onClick={onRemove} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-red-700">
            <Trash2 className="h-4 w-4" /> Remove this item
          </button>
        </div>

        <div className="flex gap-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onPrev}
            disabled={position.index === 0}
            aria-label="Previous item"
            className="flex min-h-12 w-12 items-center justify-center rounded-xl border disabled:opacity-40"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (!el.checked) update({});
              onNext();
            }}
            className="min-h-12 flex-1 rounded-xl bg-primary px-4 text-base font-semibold text-primary-foreground"
          >
            {isLast ? "Save · back to room" : "Save · next item ›"}
          </button>
        </div>
      </div>
    </div>
  );
}

function defaultResponsible(f: FlagType) {
  return f === "tenant_damage" ? ("tenant" as const) : f === "cleaning" ? ("tenant" as const) : ("landlord" as const);
}
