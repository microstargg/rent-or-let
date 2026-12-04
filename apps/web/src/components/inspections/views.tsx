"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Camera, ChevronRight, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  CLEANLINESS_LABELS,
  CONDITION_LABELS,
  copyRoom,
  defaultRoom,
  flaggedItems,
  newElement,
  uncheckedCount,
  type InspectionReport,
  type InspectionRoom,
} from "@/lib/inspections/report";
import type { InspectionSync, PhotoTarget } from "./use-inspection-sync";
import { appendNote, BottomBar, MicButton, PhotoButtons, PhotoStrip, ProgressRing, SyncLine } from "./parts";

export function roomStats(room: InspectionRoom) {
  const total = room.elements.length;
  const checked = total - uncheckedCount(room);
  const photos = room.photoUrls.length + room.elements.reduce((n, el) => n + el.photoUrls.length, 0);
  const problems = room.elements.filter((el) => ["poor", "damaged", "missing"].includes(el.condition) && el.checked).length;
  const cleaning = room.elements.filter((el) => el.cleanliness === "needs_cleaning").length;
  return { total, checked, photos, problems, cleaning, complete: room.done && checked === total };
}

function Pill({ tone, children }: { tone: "red" | "amber" | "blue"; children: React.ReactNode }) {
  const cls =
    tone === "red" ? "bg-red-50 text-red-800" : tone === "amber" ? "bg-amber-50 text-amber-900" : "bg-blue-50 text-blue-900";
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{children}</span>;
}

/* ------------------------------ Rooms ------------------------------ */

export function RoomList({
  sync,
  onOpenRoom,
  onMeters,
  onFinish,
  comparison,
  completed,
}: {
  sync: InspectionSync;
  onOpenRoom: (index: number) => void;
  onMeters: () => void;
  onFinish: () => void;
  comparison?: React.ReactNode;
  completed: boolean;
}) {
  const { report } = sync;
  const [editing, setEditing] = useState(false);
  const [newRoom, setNewRoom] = useState("");
  const doneCount = report.rooms.filter((r) => roomStats(r).complete).length;
  const firstOpen = report.rooms.findIndex((r) => !roomStats(r).complete);
  const metersDone = report.meters.length > 0 && report.meters.every((m) => m.reading.trim());

  function rooms(fn: (rooms: InspectionRoom[]) => InspectionRoom[]) {
    sync.edit((r: InspectionReport) => ({ ...r, rooms: fn(r.rooms) }));
  }

  function move(i: number, by: number) {
    rooms((list) => {
      const j = i + by;
      if (j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  }

  function nextCopyName(name: string) {
    const m = name.match(/^(.*?)(\d+)$/);
    if (m) return `${m[1]}${Number(m[2]) + 1}`;
    return `${name} 2`;
  }

  return (
    <div className="space-y-4 pb-36">
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="text-2xl font-bold tabular-nums">
            {doneCount} of {report.rooms.length} rooms done
          </p>
          <p className="text-sm text-muted-foreground">{completed ? "Completed. You can still correct it." : "Tap a room to start."}</p>
        </div>
        <button
          type="button"
          onClick={() => setEditing((e) => !e)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium"
        >
          <Pencil className="h-4 w-4" /> {editing ? "Done" : "Edit rooms"}
        </button>
      </div>

      {sync.restored && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Picked up changes saved on this phone that hadn&apos;t reached the server yet.{" "}
          <button type="button" className="font-semibold underline" onClick={sync.discardLocal}>
            Discard them
          </button>
        </p>
      )}

      {comparison}

      <ul className="space-y-2">
        {report.rooms.map((room, i) => {
          const s = roomStats(room);
          if (editing) {
            return (
              <li key={i} className="rounded-xl border p-3">
                <Input
                  aria-label="Room name"
                  className="min-h-11 text-base"
                  value={room.name}
                  onChange={(e) => rooms((list) => list.map((r, j) => (j === i ? { ...r, name: e.target.value } : r)))}
                />
                <div className="mt-2 flex flex-wrap gap-2 text-sm">
                  <button type="button" className="inline-flex min-h-10 items-center gap-1 rounded-lg border px-3" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button type="button" className="inline-flex min-h-10 items-center gap-1 rounded-lg border px-3" onClick={() => move(i, 1)} disabled={i === report.rooms.length - 1} aria-label="Move down">
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    className="inline-flex min-h-10 items-center gap-1 rounded-lg border px-3"
                    onClick={() => rooms((list) => [...list.slice(0, i + 1), copyRoom(room, nextCopyName(room.name)), ...list.slice(i + 1)])}
                  >
                    <Copy className="h-4 w-4" /> Copy
                  </button>
                  <button
                    type="button"
                    className="inline-flex min-h-10 items-center gap-1 rounded-lg border px-3 text-red-700"
                    disabled={sync.uploadsBusy}
                    onClick={() => {
                      if (window.confirm(`Remove ${room.name} and its photos?`)) rooms((list) => list.filter((_, j) => j !== i));
                    }}
                  >
                    <Trash2 className="h-4 w-4" /> Remove
                  </button>
                </div>
              </li>
            );
          }
          return (
            <li key={i}>
              <button
                type="button"
                onClick={() => onOpenRoom(i)}
                className="flex min-h-16 w-full items-center gap-3 rounded-xl border bg-card px-3 py-2.5 text-left hover:bg-muted/40"
              >
                <ProgressRing done={s.checked} total={s.total} complete={s.complete} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{room.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {s.total} item{s.total === 1 ? "" : "s"} · {s.photos} photo{s.photos === 1 ? "" : "s"}
                  </span>
                </span>
                {s.problems > 0 && <Pill tone="red">{s.problems} issue{s.problems === 1 ? "" : "s"}</Pill>}
                {s.cleaning > 0 && <Pill tone="amber">{s.cleaning} clean</Pill>}
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          );
        })}
        {editing ? (
          <li className="flex gap-2">
            <Input
              aria-label="New room name"
              placeholder="New room, e.g. Utility"
              className="min-h-11 flex-1 text-base"
              value={newRoom}
              onChange={(e) => setNewRoom(e.target.value)}
            />
            <button
              type="button"
              className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground"
              onClick={() => {
                rooms((list) => [...list, defaultRoom(newRoom.trim() || `Room ${list.length + 1}`, "Walls", "Ceiling", "Flooring")]);
                setNewRoom("");
              }}
            >
              <Plus className="h-4 w-4" /> Add
            </button>
          </li>
        ) : (
          <>
            <li>
              <button type="button" onClick={onMeters} className="flex min-h-16 w-full items-center gap-3 rounded-xl border bg-card px-3 py-2.5 text-left hover:bg-muted/40">
                <ProgressRing done={report.meters.filter((m) => m.reading.trim()).length} total={report.meters.length} complete={metersDone} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Meters, keys and alarms</span>
                  <span className="block text-xs text-muted-foreground">Readings, keys handed over, smoke and CO tests</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
            <li>
              <button type="button" onClick={onFinish} className="flex min-h-16 w-full items-center gap-3 rounded-xl border bg-card px-3 py-2.5 text-left hover:bg-muted/40">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-bold text-primary">✓</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Issues and finish</span>
                  <span className="block text-xs text-muted-foreground">
                    {flaggedItems(report).length ? `${flaggedItems(report).length} flagged · ` : ""}repairs, summary, complete and PDF
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          </>
        )}
      </ul>

      <BottomBar status={<SyncLine sync={sync} />}>
        <button
          type="button"
          onClick={() => (firstOpen >= 0 ? onOpenRoom(firstOpen) : onFinish())}
          className="min-h-12 flex-1 rounded-xl bg-primary px-4 text-base font-semibold text-primary-foreground"
        >
          {firstOpen >= 0 ? `Continue: ${report.rooms[firstOpen]!.name}` : "Finish"}
        </button>
      </BottomBar>
    </div>
  );
}

/* ------------------------------ One room ------------------------------ */

export function RoomView({
  sync,
  index,
  baseline,
  onBack,
  onOpenItem,
  onNextRoom,
  onCamera,
  onOpenPhoto,
}: {
  sync: InspectionSync;
  index: number;
  baseline?: InspectionRoom;
  onBack: () => void;
  onOpenItem: (element: number) => void;
  onNextRoom: () => void;
  onCamera: (target: PhotoTarget, title: string) => void;
  onOpenPhoto: (target: PhotoTarget, url: string) => void;
}) {
  const room = sync.report.rooms[index];
  const [undo, setUndo] = useState<InspectionRoom | null>(null);
  const [showNotes, setShowNotes] = useState(Boolean(room?.notes));
  if (!room) return null;
  const target: PhotoTarget = { kind: "room", room: index };
  const unchecked = uncheckedCount(room);

  function setRoom(fn: (r: InspectionRoom) => InspectionRoom) {
    sync.edit((rep) => ({ ...rep, rooms: rep.rooms.map((r, i) => (i === index ? fn(r) : r)) }));
  }

  function restAllGood() {
    setUndo(room!);
    setRoom((r) => ({
      ...r,
      elements: r.elements.map((el) =>
        el.checked ? el : { ...el, checked: true, condition: "good", cleanliness: el.cleanliness ?? "clean" }
      ),
    }));
    setTimeout(() => setUndo(null), 8000);
  }

  return (
    <div className="space-y-4 pb-40">
      <div>
        <button type="button" onClick={onBack} className="-ml-1 min-h-10 px-1 text-sm font-medium text-primary">
          ‹ All rooms
        </button>
        <h2 className="text-2xl font-bold">{room.name}</h2>
        <p className="text-sm text-muted-foreground">
          Room {index + 1} of {sync.report.rooms.length}
          {unchecked ? ` · ${unchecked} not checked` : " · all checked"}
        </p>
      </div>

      <section className="space-y-2 rounded-xl border p-3">
        <p className="text-sm font-semibold">Room overview</p>
        <PhotoStrip sync={sync} target={target} urls={room.photoUrls} notes={room.photoNotes} size="sm" onOpen={(u) => onOpenPhoto(target, u)} />
        <PhotoButtons
          onCamera={() => onCamera(target, `${room.name}: overview`)}
          onFiles={(f) => sync.enqueue(target, f)}
          cameraLabel="Photograph the room"
        />
        {showNotes ? (
          <div className="flex items-start gap-2 pt-1">
            <Textarea
              aria-label="Room notes"
              rows={2}
              className="flex-1 text-base"
              placeholder="General notes for the room"
              value={room.notes}
              onChange={(e) => setRoom((r) => ({ ...r, notes: e.target.value }))}
            />
            <MicButton onText={(t) => setRoom((r) => ({ ...r, notes: appendNote(r.notes, t) }))} />
          </div>
        ) : (
          <button type="button" className="min-h-10 text-sm font-medium text-primary" onClick={() => setShowNotes(true)}>
            + Room notes
          </button>
        )}
      </section>

      <ul className="space-y-2">
        {room.elements.map((el, ei) => {
          const prev = baseline?.elements.find((b) => b.name === el.name);
          const bad = el.checked && ["poor", "damaged", "missing"].includes(el.condition);
          return (
            <li key={ei}>
              <button
                type="button"
                onClick={() => onOpenItem(ei)}
                className="flex min-h-14 w-full items-center gap-3 rounded-xl border bg-card px-3 py-2 text-left hover:bg-muted/40"
              >
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${!el.checked ? "border-2 border-muted-foreground/40" : bad ? "bg-red-700" : el.condition === "fair" ? "bg-amber-600" : "bg-green-600"}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{el.name}</span>
                  <span className={`block truncate text-xs ${bad ? "font-medium text-red-700" : "text-muted-foreground"}`}>
                    {el.checked
                      ? [CONDITION_LABELS[el.condition], el.cleanliness ? CLEANLINESS_LABELS[el.cleanliness] : null, el.notes || null]
                          .filter(Boolean)
                          .join(" · ")
                      : prev
                        ? `Not checked · was ${CONDITION_LABELS[prev.condition].toLowerCase()}`
                        : "Not checked"}
                  </span>
                </span>
                {el.photoUrls.length + sync.pendingFor({ kind: "element", room: index, element: ei }).length > 0 && (
                  <Pill tone="blue">
                    <Camera className="mr-0.5 inline h-3 w-3 align-[-2px]" />
                    {el.photoUrls.length + sync.pendingFor({ kind: "element", room: index, element: ei }).length}
                  </Pill>
                )}
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            className="flex min-h-12 w-full items-center justify-center gap-1 rounded-xl border border-dashed text-sm font-medium text-primary"
            onClick={() => {
              setRoom((r) => ({ ...r, elements: [...r.elements, newElement("New item")] }));
              onOpenItem(room.elements.length);
            }}
          >
            <Plus className="h-4 w-4" /> Add item
          </button>
        </li>
      </ul>

      <BottomBar
        status={
          undo ? (
            <p className="flex items-center justify-between text-xs font-medium text-green-800" role="status">
              Marked the rest good and clean.
              <button
                type="button"
                className="min-h-8 px-2 font-semibold text-primary underline"
                onClick={() => {
                  const prev = undo;
                  setRoom(() => prev);
                  setUndo(null);
                }}
              >
                Undo
              </button>
            </p>
          ) : (
            <SyncLine sync={sync} />
          )
        }
      >
        {unchecked > 0 && (
          <button type="button" onClick={restAllGood} className="min-h-12 flex-1 rounded-xl border px-3 text-sm font-semibold text-primary">
            Rest all good ({unchecked})
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setRoom((r) => ({ ...r, done: true }));
            onNextRoom();
          }}
          className="min-h-12 flex-1 rounded-xl bg-primary px-3 text-base font-semibold text-primary-foreground"
        >
          {index < sync.report.rooms.length - 1 ? "Next room ›" : "Meters ›"}
        </button>
      </BottomBar>
    </div>
  );
}

/* ------------------------------ Meters ------------------------------ */

export function MetersView({
  sync,
  baseline,
  onBack,
  onNext,
  onCamera,
  onOpenPhoto,
  children,
}: {
  sync: InspectionSync;
  baseline: InspectionReport | null;
  onBack: () => void;
  onNext: () => void;
  onCamera: (target: PhotoTarget, title: string, single?: boolean) => void;
  onOpenPhoto: (target: PhotoTarget, url: string) => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-4 pb-36">
      <div>
        <button type="button" onClick={onBack} className="-ml-1 min-h-10 px-1 text-sm font-medium text-primary">
          ‹ All rooms
        </button>
        <h2 className="text-2xl font-bold">Meters, keys and alarms</h2>
      </div>
      {sync.report.meters.map((meter, i) => {
        const prev = baseline?.meters.find((m) => m.type === meter.type);
        const target: PhotoTarget = { kind: "meter", meter: i };
        return (
          <section key={meter.type} className="space-y-2 rounded-xl border p-3">
            <label htmlFor={`meter-${i}`} className="block font-semibold capitalize">
              {meter.type}
            </label>
            {prev?.reading && <p className="text-xs text-muted-foreground">At check-in: {prev.reading}</p>}
            <Input
              id={`meter-${i}`}
              className="min-h-12 text-lg tabular-nums"
              inputMode="decimal"
              placeholder="Reading"
              value={meter.reading}
              onChange={(e) =>
                sync.edit((r) => ({ ...r, meters: r.meters.map((m, j) => (j === i ? { ...m, reading: e.target.value } : m)) }))
              }
            />
            <PhotoStrip sync={sync} target={target} urls={meter.photoUrl ? [meter.photoUrl] : []} size="sm" onOpen={(u) => onOpenPhoto(target, u)} />
            <PhotoButtons single onCamera={() => onCamera(target, `${meter.type} meter`, true)} onFiles={(f) => sync.enqueue(target, f ? Array.from(f).slice(0, 1) : null)} cameraLabel="Photo of meter" />
          </section>
        );
      })}
      {children}
      <BottomBar status={<SyncLine sync={sync} />}>
        <button type="button" onClick={onNext} className="min-h-12 flex-1 rounded-xl bg-primary px-4 text-base font-semibold text-primary-foreground">
          Finish ›
        </button>
      </BottomBar>
    </div>
  );
}
