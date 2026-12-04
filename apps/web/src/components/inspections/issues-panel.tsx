"use client";

import { useState } from "react";
import { CONDITION_LABELS, FLAG_LABELS, RESPONSIBLE_LABELS, flaggedItems } from "@/lib/inspections/report";
import type { InspectionSync } from "./use-inspection-sync";

/**
 * Everything flagged during the visit, each one tap from a repair job with its
 * notes and photos. Items rated poor, damaged or missing without a flag are
 * listed underneath so nothing slips through.
 */
export function IssuesPanel({
  sync,
  inspectionId,
  onOpenItem,
}: {
  sync: InspectionSync;
  inspectionId: string;
  onOpenItem: (room: number, element: number) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const flagged = flaggedItems(sync.report);
  const unflagged = sync.report.rooms.flatMap((r, room) =>
    r.elements.flatMap((el, element) =>
      !el.flag && el.checked && ["poor", "damaged", "missing"].includes(el.condition) ? [{ room, element, roomName: r.name, el }] : []
    )
  );

  async function raise(room: number, element: number) {
    const r = sync.report.rooms[room];
    const el = r?.elements[element];
    if (!r || !el) return;
    setBusy(`${room}:${element}`);
    setError(null);
    // Make sure the server has the latest notes and flag before copying them.
    const saved = await sync.save();
    if (!saved) {
      setBusy(null);
      setError("Couldn't save first. Check your signal and try again.");
      return;
    }
    try {
      const res = await fetch(`/api/admin/inspections/${inspectionId}/issues`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room, element, room_name: r.name, element_name: el.name }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ticketId) throw new Error(data.error ?? "Could not raise the repair");
      sync.edit((rep) => ({
        ...rep,
        rooms: rep.rooms.map((rm, ri) =>
          ri !== room
            ? rm
            : {
                ...rm,
                elements: rm.elements.map((e, ei) =>
                  ei === element ? { ...e, flag: { ...(e.flag ?? { type: "repair", responsible: "landlord" }), ticketId: data.ticketId } } : e
                ),
              }
        ),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not raise the repair");
    } finally {
      setBusy(null);
    }
  }

  if (!flagged.length && !unflagged.length) {
    return (
      <section className="rounded-xl border p-3">
        <p className="font-semibold">Issues</p>
        <p className="text-sm text-muted-foreground">Nothing flagged. Flag an item from its sheet if something needs doing.</p>
      </section>
    );
  }

  return (
    <section className="rounded-xl border">
      <div className="border-b px-3 py-2.5">
        <p className="font-semibold">Issues ({flagged.length})</p>
        <p className="text-xs text-muted-foreground">Raise a repair for anything that needs fixing. Its notes and photos go with it.</p>
      </div>
      <ul className="divide-y">
        {flagged.map(({ room, element, roomName, el, flag }) => {
          const canRaise = flag.type === "repair" || (flag.type === "cleaning" && flag.responsible !== "tenant");
          const key = `${room}:${element}`;
          return (
            <li key={key} className="flex items-center gap-3 px-3 py-2.5">
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpenItem(room, element)}>
                <span className="block truncate font-medium">
                  {roomName}: {el.name}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {FLAG_LABELS[flag.type]}
                  {flag.type !== "note" ? ` · ${RESPONSIBLE_LABELS[flag.responsible]}` : ""}
                  {el.notes ? ` · ${el.notes}` : ""}
                </span>
              </button>
              {flag.ticketId ? (
                <a href={`/tickets/${flag.ticketId}`} className="shrink-0 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-900">
                  Repair raised
                </a>
              ) : canRaise ? (
                <button
                  type="button"
                  disabled={busy !== null || !sync.online}
                  onClick={() => raise(room, element)}
                  className="min-h-10 shrink-0 rounded-full bg-red-700 px-3 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {busy === key ? "Raising…" : "Raise repair"}
                </button>
              ) : (
                <span className="shrink-0 rounded-full bg-muted px-3 py-1.5 text-xs font-semibold text-muted-foreground">
                  {flag.type === "tenant_damage" ? "Tenant" : flag.type === "cleaning" ? "Tenant to clean" : "Note"}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {unflagged.length > 0 && (
        <div className="border-t px-3 py-2.5">
          <p className="text-xs font-semibold text-amber-900">Rated poor or worse but not flagged</p>
          <ul className="mt-1 space-y-0.5">
            {unflagged.map(({ room, element, roomName, el }) => (
              <li key={`${room}:${element}`}>
                <button type="button" className="min-h-9 text-left text-sm underline" onClick={() => onOpenItem(room, element)}>
                  {roomName}: {el.name} ({CONDITION_LABELS[el.condition].toLowerCase()})
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!sync.online && <p className="border-t px-3 py-2 text-xs text-amber-800">Repairs can be raised once you have signal.</p>}
      {error && <p className="border-t px-3 py-2 text-xs text-red-700">{error}</p>}
    </section>
  );
}
