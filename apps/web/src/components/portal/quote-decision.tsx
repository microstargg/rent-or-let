"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { decideOnQuote, decideOnRefurb } from "@/app/landlord-portal/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

/** Approve or decline a quote (workOrderId) or a refurb plan (projectId). */
export function QuoteDecision({ workOrderId, projectId }: { workOrderId?: string; projectId?: string }) {
  const id = workOrderId ?? projectId ?? "";
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "declining">("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [note, setNote] = useState("");

  async function send(action: "approved" | "declined") {
    setBusy(true);
    setError(null);
    const noteOrNull = action === "declined" ? note : null;
    const res = projectId
      ? await decideOnRefurb({ projectId, action, note: noteOrNull })
      : await decideOnQuote({ workOrderId: id, action, note: noteOrNull });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setDone(
      action === "approved"
        ? projectId
          ? "Approved. We'll get the work booked in."
          : "Approved. We'll book the work in."
        : "Declined. Your agent will be in touch."
    );
    router.refresh();
  }

  if (done) return <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">{done}</p>;

  return (
    <div className="space-y-2">
      {mode === "declining" && (
        <div>
          <label htmlFor={`decline-${id}`} className="text-sm font-medium">
            Why not? (optional)
          </label>
          <Textarea
            id={`decline-${id}`}
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="For example: please get a second quote"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Some repairs are a legal duty for landlords, so your agent may need to talk it through with you.
          </p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {mode === "idle" ? (
          <>
            <Button size="sm" disabled={busy} onClick={() => send("approved")}>
              Approve
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setMode("declining")}>
              Decline
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" variant="destructive" disabled={busy} onClick={() => send("declined")}>
              Confirm decline
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setMode("idle")}>
              Cancel
            </Button>
          </>
        )}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
