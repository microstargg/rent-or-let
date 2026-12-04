"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ChevronDown, Flag, ImagePlus, MoreHorizontal, PencilLine, Sparkles, Trash2 } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  CLEANLINESS_LABELS,
  CONDITION_LABELS,
  ELEMENT_CONDITIONS,
  FLAG_TYPES,
  RESPONSIBLE,
  RESPONSIBLE_LABELS,
  type FlagType,
  type InspectionElement,
} from "@/lib/inspections/report";
import { conditionLabel } from "@/lib/inspections/compare";
import type { InspectionSync, PhotoTarget } from "./use-inspection-sync";
import { appendNote, MicButton, PhotoStrip } from "./parts";

const SHORT_FLAG: Record<FlagType, string> = {
  repair: "Repair",
  cleaning: "Cleaning",
  tenant_damage: "Tenant damage",
  note: "Note only",
};

const BAD = ["poor", "damaged", "missing"];

/**
 * One item in a room. Closed, it is a single summary row. Tapped, it opens in
 * place with the condition and four buttons (Photo, Note, Issue, Dirty); the
 * note and issue boxes only appear when used, or when the item has a problem.
 */
export function ItemCard({
  sync,
  room,
  element,
  baseline,
  phrases,
  open,
  isLast,
  onToggle,
  onDone,
  onCamera,
  onOpenPhoto,
  onRemove,
}: {
  sync: InspectionSync;
  room: number;
  element: number;
  baseline?: InspectionElement;
  phrases: string[];
  open: boolean;
  isLast: boolean;
  onToggle: () => void;
  onDone: () => void;
  onCamera: (target: PhotoTarget, title: string) => void;
  onOpenPhoto: (target: PhotoTarget, url: string) => void;
  onRemove: () => void;
}) {
  const el = sync.report.rooms[room]?.elements[element];
  const roomName = sync.report.rooms[room]?.name ?? "";
  const card = useRef<HTMLLIElement>(null);
  const [showNote, setShowNote] = useState(false);
  const [showIssue, setShowIssue] = useState(false);
  const [showMore, setShowMore] = useState(false);

  useEffect(() => {
    if (!open) return;
    setShowMore(el?.name === "New item");
    // Bring the opened item to the top so its buttons are in thumb reach.
    requestAnimationFrame(() => card.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!el) return null;
  const target: PhotoTarget = { kind: "element", room, element };
  const pending = sync.pendingFor(target).length;
  const photoCount = el.photoUrls.length + pending;
  const bad = el.checked && BAD.includes(el.condition);
  const noteOpen = showNote || Boolean(el.notes);
  const issueOpen = showIssue || Boolean(el.flag) || bad;
  const dirty = el.cleanliness === "needs_cleaning";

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

  const summary = el.checked
    ? [
        CONDITION_LABELS[el.condition],
        el.cleanliness ? CLEANLINESS_LABELS[el.cleanliness] : null,
        el.flag ? `⚑ ${SHORT_FLAG[el.flag.type]}` : null,
        el.notes || null,
      ]
        .filter(Boolean)
        .join(" · ")
    : baseline
      ? `Not checked · was ${CONDITION_LABELS[baseline.condition].toLowerCase()}`
      : "Not checked";

  return (
    <li ref={card} className={cn("scroll-mt-20 rounded-xl border bg-card", open && "border-2 border-primary")}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left"
      >
        <span
          className={cn(
            "h-2.5 w-2.5 shrink-0 rounded-full",
            !el.checked ? "border-2 border-muted-foreground/40" : bad ? "bg-red-700" : el.condition === "fair" ? "bg-amber-600" : "bg-green-600"
          )}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{el.name}</span>
          <span className={cn("block truncate text-xs", bad ? "font-medium text-red-700" : "text-muted-foreground")}>{summary}</span>
        </span>
        {photoCount > 0 && (
          <span className="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800">
            <Camera className="mr-0.5 inline h-3 w-3 align-[-2px]" />
            {photoCount}
          </span>
        )}
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="space-y-2.5 px-3 pb-3">
          {baseline && (
            <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
              At check-in: <span className="font-medium text-foreground">{conditionLabel(baseline.condition)}</span>
              {baseline.cleanliness ? ` · ${CLEANLINESS_LABELS[baseline.cleanliness]}` : ""}
              {baseline.notes ? ` · ${baseline.notes}` : ""}
            </p>
          )}

          <div className="grid grid-cols-5 gap-1" role="group" aria-label="Condition">
            {ELEMENT_CONDITIONS.map((c) => {
              const on = el.checked && el.condition === c;
              const danger = c === "damaged" || c === "missing";
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() => update({ condition: c, cleanliness: el.cleanliness ?? "clean" })}
                  className={cn(
                    "min-h-11 rounded-lg border px-0.5 text-[13px] font-medium",
                    on
                      ? danger
                        ? "border-red-700 bg-red-700 text-white"
                        : c === "poor"
                          ? "border-amber-700 bg-amber-700 text-white"
                          : "border-primary bg-primary text-primary-foreground"
                      : "border-input bg-background"
                  )}
                >
                  {CONDITION_LABELS[c]}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            <ActionButton lit={photoCount > 0} onClick={() => onCamera(target, `${roomName}: ${el.name}`)}>
              <Camera className="h-4 w-4" /> Photo
            </ActionButton>
            <ActionButton lit={noteOpen} onClick={() => setShowNote((v) => !v || Boolean(el.notes))}>
              <PencilLine className="h-4 w-4" /> Note
            </ActionButton>
            <ActionButton lit={issueOpen} danger={Boolean(el.flag) && el.flag?.type !== "note"} onClick={() => setShowIssue((v) => !v)}>
              <Flag className="h-4 w-4" /> Issue
            </ActionButton>
            <ActionButton lit={dirty} warn onClick={() => update({ cleanliness: dirty ? "clean" : "needs_cleaning" })}>
              <Sparkles className="h-4 w-4" /> Dirty
            </ActionButton>
          </div>

          {photoCount > 0 && (
            <PhotoStrip sync={sync} target={target} urls={el.photoUrls} notes={el.photoNotes} size="sm" onOpen={(url) => onOpenPhoto(target, url)} />
          )}

          {noteOpen && (
            <div className="space-y-1.5">
              <div className="flex items-start gap-2">
                <Textarea
                  aria-label="Notes"
                  rows={2}
                  className="min-h-[3.25rem] flex-1 text-base"
                  placeholder="What you see"
                  autoFocus={showNote && !el.notes}
                  value={el.notes}
                  onChange={(e) => update({ notes: e.target.value })}
                />
                <MicButton onText={(t) => update({ notes: appendNote(el.notes, t) })} />
              </div>
              {phrases.length > 0 && (
                <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1">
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
            </div>
          )}

          {issueOpen && (
            <div className="space-y-2 rounded-lg border border-red-200 bg-red-50/60 p-2.5">
              <p className="text-xs font-semibold text-muted-foreground">What needs doing?</p>
              <div className="grid grid-cols-2 gap-1.5">
                {FLAG_TYPES.map((f) => {
                  const on = el.flag?.type === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        update({
                          flag: on
                            ? el.flag?.ticketId
                              ? el.flag
                              : null
                            : { ...(el.flag ?? {}), type: f, responsible: el.flag?.responsible ?? defaultResponsible(f) },
                        })
                      }
                      className={cn(
                        "min-h-10 rounded-lg border text-sm font-medium",
                        on ? (f === "note" ? "border-primary bg-primary text-primary-foreground" : "border-red-700 bg-red-700 text-white") : "border-input bg-background"
                      )}
                    >
                      {SHORT_FLAG[f]}
                    </button>
                  );
                })}
              </div>
              {el.flag && el.flag.type !== "note" && (
                <>
                  <p className="text-xs font-semibold text-muted-foreground">Who&apos;s responsible?</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {RESPONSIBLE.map((r) => (
                      <button
                        key={r}
                        type="button"
                        aria-pressed={el.flag?.responsible === r}
                        onClick={() => el.flag && update({ flag: { ...el.flag, responsible: r } })}
                        className={cn(
                          "min-h-10 rounded-lg border text-sm font-medium",
                          el.flag?.responsible === r ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background"
                        )}
                      >
                        {RESPONSIBLE_LABELS[r]}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {el.flag?.ticketId && (
                <a href={`/tickets/${el.flag.ticketId}`} className="inline-block text-sm font-medium text-primary underline">
                  Repair raised. Open it
                </a>
              )}
            </div>
          )}

          {showMore && (
            <div className="space-y-2 rounded-lg bg-muted/50 p-2.5">
              <label className="block text-xs font-semibold text-muted-foreground">
                Item name
                <input
                  className="mt-1 block min-h-11 w-full rounded-lg border bg-background px-3 text-base font-normal text-foreground"
                  value={el.name}
                  autoFocus={el.name === "New item"}
                  onFocus={(e) => el.name === "New item" && e.target.select()}
                  onChange={(e) => update({ name: e.target.value })}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border bg-background px-3 text-sm font-medium">
                  <ImagePlus className="h-4 w-4" /> Add from photo library
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      sync.enqueue(target, e.target.files);
                      update({});
                      e.target.value = "";
                    }}
                  />
                </label>
                <button type="button" onClick={onRemove} className="inline-flex min-h-10 items-center gap-1.5 px-2 text-sm text-red-700">
                  <Trash2 className="h-4 w-4" /> Remove item
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              aria-expanded={showMore}
              className="inline-flex min-h-11 items-center gap-1.5 px-1 text-sm text-muted-foreground"
            >
              <MoreHorizontal className="h-4 w-4" /> {showMore ? "Less" : "More"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!el.checked) update({ cleanliness: el.cleanliness ?? "clean" });
                onDone();
              }}
              className="min-h-11 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground"
            >
              {isLast ? "Done" : "Done · next ›"}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function ActionButton({
  lit,
  danger,
  warn,
  onClick,
  children,
}: {
  lit?: boolean;
  danger?: boolean;
  warn?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={lit}
      onClick={onClick}
      className={cn(
        "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg border text-xs font-medium",
        !lit
          ? "border-input bg-background"
          : danger
            ? "border-red-700 bg-red-50 text-red-800"
            : warn
              ? "border-amber-700 bg-amber-50 text-amber-800"
              : "border-blue-700 bg-blue-50 text-blue-800"
      )}
    >
      {children}
    </button>
  );
}

function defaultResponsible(f: FlagType) {
  return f === "tenant_damage" || f === "cleaning" ? ("tenant" as const) : ("landlord" as const);
}
