"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/admin/admin-page";
import { TICKET_STATUS_LABEL, isClosedTicketStatus, ticketStatusTone } from "@/lib/maintenance/job-stage";

/**
 * A ticket's status follows its jobs. By hand you can only close, cancel or reopen.
 */
export function TicketStatusControl({ id, status, openJobs }: { id: string; status: string; openJobs: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<"" | "completed" | "cancelled">("");
  const [error, setError] = useState(false);
  const closed = isClosedTicketStatus(status);

  async function set(next: "completed" | "cancelled" | "open") {
    setBusy(true);
    setError(false);
    try {
      const res = await fetch(`/api/admin/tickets/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) throw new Error();
      setAsking("");
      router.refresh();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={TICKET_STATUS_LABEL[status] ?? status} tone={ticketStatusTone(status)} />
        {closed ? (
          <Button type="button" size="sm" variant="outline" className="min-h-9" disabled={busy} onClick={() => void set("open")}>
            Reopen
          </Button>
        ) : (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-9"
              disabled={busy}
              onClick={() => (openJobs ? setAsking("completed") : void set("completed"))}
            >
              Close ticket
            </Button>
            <Button type="button" size="sm" variant="ghost" className="min-h-9 text-muted-foreground" disabled={busy} onClick={() => setAsking("cancelled")}>
              Cancel ticket
            </Button>
          </>
        )}
      </div>
      {asking && (
        <div role="alert" className="max-w-sm rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <p>
            {asking === "cancelled"
              ? "Cancel this ticket? Use this when nothing needs doing. Open jobs are left as they are, so cancel those too."
              : `${openJobs} job${openJobs === 1 ? " is" : "s are"} still open. Usually the ticket closes on its own when the last job is done. Close it anyway?`}
          </p>
          <div className="mt-2 flex gap-2">
            <Button type="button" size="sm" className="min-h-9" disabled={busy} onClick={() => void set(asking)}>
              {asking === "cancelled" ? "Cancel ticket" : "Close anyway"}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="min-h-9" onClick={() => setAsking("")}>
              Keep it open
            </Button>
          </div>
        </div>
      )}
      {error && <p className="text-xs text-destructive">Not saved. Try again.</p>}
    </div>
  );
}
