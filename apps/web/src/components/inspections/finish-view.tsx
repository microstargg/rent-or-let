"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { InspectionSync } from "./use-inspection-sync";
import { BottomBar, MicButton, appendNote, SyncLine } from "./parts";
import { roomStats } from "./views";

export function FinishView({
  sync,
  inspectionId,
  completed,
  onBack,
  onOpenRoom,
  children,
}: {
  sync: InspectionSync;
  inspectionId: string;
  completed: boolean;
  onBack: () => void;
  onOpenRoom: (index: number) => void;
  /** Extra sections (issues, sign-off) shown above the summary. */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const open = sync.report.rooms.map((r, i) => ({ r, i, s: roomStats(r) })).filter(({ s }) => !s.complete);

  async function complete() {
    setMessage(null);
    const ok = await sync.save(true);
    setMessage(ok ? "Inspection completed." : "Could not complete. Check your signal and try again; nothing is lost.");
    if (ok) router.refresh();
  }

  return (
    <div className="space-y-4 pb-40">
      <div>
        <button type="button" onClick={onBack} className="-ml-1 min-h-10 px-1 text-sm font-medium text-primary">
          ‹ All rooms
        </button>
        <h2 className="text-2xl font-bold">Finish</h2>
      </div>

      {open.length > 0 && (
        <section className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">Not finished yet</p>
          <ul className="mt-1 space-y-1">
            {open.map(({ r, i, s }) => (
              <li key={i}>
                <button type="button" className="min-h-9 text-left underline" onClick={() => onOpenRoom(i)}>
                  {r.name}
                  {s.total - s.checked ? ` (${s.total - s.checked} not checked)` : ""}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {children}

      <section className="space-y-3 rounded-xl border p-3">
        <div>
          <label htmlFor="insp-summary" className="text-sm font-semibold">
            Summary
          </label>
          <Input
            id="insp-summary"
            className="mt-1.5 min-h-11 text-base"
            placeholder="e.g. Good condition overall, minor wear"
            value={sync.summary}
            onChange={(e) => sync.setSummary(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="insp-notes" className="text-sm font-semibold">
            Notes
          </label>
          <div className="mt-1.5 flex items-start gap-2">
            <Textarea
              id="insp-notes"
              rows={3}
              className="flex-1 text-base"
              value={sync.notes}
              onChange={(e) => sync.setNotes(e.target.value)}
            />
            <MicButton onText={(t) => sync.setNotes(appendNote(sync.notes, t))} />
          </div>
        </div>
        <a
          href={`/api/inspections/${inspectionId}/pdf`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center rounded-lg border px-3 text-sm font-medium"
        >
          Download PDF
        </a>
        {message && <p className="text-sm text-muted-foreground" role="status">{message}</p>}
      </section>

      <BottomBar status={<SyncLine sync={sync} />}>
        <button
          type="button"
          onClick={() => void sync.save()}
          disabled={sync.saveState === "saving"}
          className="min-h-12 rounded-xl border px-4 text-sm font-semibold"
        >
          Save now
        </button>
        {!completed ? (
          <button
            type="button"
            onClick={complete}
            disabled={sync.saveState === "saving" || sync.uploadsBusy || sync.failedCount > 0 || !sync.online}
            className="min-h-12 flex-1 rounded-xl bg-primary px-4 text-base font-semibold text-primary-foreground disabled:opacity-50"
          >
            {!sync.online
              ? "Complete when back online"
              : sync.uploadsBusy
                ? "Waiting for photos…"
                : sync.failedCount
                  ? "Retry failed photos first"
                  : "Complete inspection"}
          </button>
        ) : (
          <span className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-green-50 text-sm font-semibold text-green-800">
            Completed
          </span>
        )}
      </BottomBar>
    </div>
  );
}
