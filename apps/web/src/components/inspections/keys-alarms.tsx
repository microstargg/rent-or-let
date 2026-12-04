"use client";

import { Minus, Plus, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { ALARM_TYPES, type InspectionAlarm, type InspectionKey } from "@/lib/inspections/report";
import type { InspectionSync } from "./use-inspection-sync";
import { Chip } from "./parts";

/** Keys handed over and smoke / CO alarm tests, with the time each alarm was tested. */
export function KeysAndAlarms({ sync }: { sync: InspectionSync }) {
  const { keys, alarms } = sync.report;
  const setKeys = (fn: (k: InspectionKey[]) => InspectionKey[]) => sync.edit((r) => ({ ...r, keys: fn(r.keys) }));
  const setAlarms = (fn: (a: InspectionAlarm[]) => InspectionAlarm[]) => sync.edit((r) => ({ ...r, alarms: fn(r.alarms) }));

  return (
    <>
      <section className="space-y-2 rounded-xl border p-3">
        <p className="font-semibold">Keys</p>
        {keys.map((k, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              aria-label="Key"
              className="min-h-11 flex-1 text-base"
              value={k.name}
              placeholder="e.g. Front door"
              onChange={(e) => setKeys((list) => list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
            />
            <div className="flex items-center rounded-lg border">
              <button type="button" aria-label="One fewer" className="flex h-11 w-10 items-center justify-center" onClick={() => setKeys((list) => list.map((x, j) => (j === i ? { ...x, count: Math.max(0, x.count - 1) } : x)))}>
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-6 text-center font-semibold tabular-nums">{k.count}</span>
              <button type="button" aria-label="One more" className="flex h-11 w-10 items-center justify-center" onClick={() => setKeys((list) => list.map((x, j) => (j === i ? { ...x, count: Math.min(99, x.count + 1) } : x)))}>
                <Plus className="h-4 w-4" />
              </button>
            </div>
            <button type="button" aria-label="Remove key" className="flex h-11 w-9 items-center justify-center text-red-700" onClick={() => setKeys((list) => list.filter((_, j) => j !== i))}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        <button type="button" className="min-h-10 text-sm font-medium text-primary" onClick={() => setKeys((list) => [...list, { name: "", count: 1, notes: "" }])}>
          + Add key or fob
        </button>
      </section>

      <section className="space-y-3 rounded-xl border p-3">
        <div>
          <p className="font-semibold">Smoke and CO alarms</p>
          <p className="text-xs text-muted-foreground">Press the test button on each one. Check-in: the law needs them working on day one.</p>
        </div>
        {alarms.map((a, i) => (
          <div key={i} className="space-y-2 rounded-lg bg-muted/40 p-2.5">
            <div className="flex items-center gap-2">
              <select
                aria-label="Alarm type"
                className="h-11 w-24 shrink-0 rounded-md border bg-background px-2 text-sm"
                value={a.type}
                onChange={(e) => setAlarms((list) => list.map((x, j) => (j === i ? { ...x, type: e.target.value as InspectionAlarm["type"] } : x)))}
              >
                {ALARM_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t === "co" ? "CO" : "Smoke"}
                  </option>
                ))}
              </select>
              <Input
                aria-label="Where"
                className="min-h-11 flex-1 text-base"
                placeholder="Where, e.g. Landing"
                value={a.location}
                onChange={(e) => setAlarms((list) => list.map((x, j) => (j === i ? { ...x, location: e.target.value } : x)))}
              />
              <button type="button" aria-label="Remove alarm" className="flex h-11 w-9 items-center justify-center text-red-700" onClick={() => setAlarms((list) => list.filter((_, j) => j !== i))}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Chip on={a.result === "working"} onClick={() => setAlarms((list) => list.map((x, j) => (j === i ? { ...x, result: "working", testedAt: new Date().toISOString() } : x)))}>
                Tested, working
              </Chip>
              <Chip tone="danger" on={a.result === "not_working"} onClick={() => setAlarms((list) => list.map((x, j) => (j === i ? { ...x, result: "not_working", testedAt: new Date().toISOString() } : x)))}>
                Not working
              </Chip>
              {a.testedAt && (
                <span className="text-xs text-muted-foreground">
                  {new Date(a.testedAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}
                </span>
              )}
            </div>
          </div>
        ))}
        <button type="button" className="min-h-10 text-sm font-medium text-primary" onClick={() => setAlarms((list) => [...list, { type: "smoke", location: "", result: null }])}>
          + Add alarm
        </button>
        {alarms.some((a) => a.result === "not_working") && (
          <p className="rounded-lg bg-red-50 p-2 text-sm font-medium text-red-800">An alarm isn&apos;t working. Replace it before the tenant moves in, and raise a repair.</p>
        )}
      </section>
    </>
  );
}
