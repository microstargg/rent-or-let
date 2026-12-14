"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TicketPhotoUpload } from "@/components/admin/ticket-photo-upload";
import { JobWhoForm, type ContractorOption } from "@/components/admin/job-who-form";
import type { StaffOption } from "@/components/admin/assignee-select";
import type { JobStage } from "@/lib/maintenance/job-stage";

const box = "mt-4 rounded-xl border bg-card p-4";
const area = "mt-1 w-full rounded-md border bg-background px-3 py-2 text-base";

/** The buttons at the bottom of the phone job screen, by where the job is. */
export function JobScreenActions({
  ticketId,
  jobId,
  stage,
  assigneeStaffId,
  me,
  finalCost,
  costEstimate,
  clientCharge,
  staff,
  contractors,
}: {
  ticketId: string;
  jobId: string;
  stage: JobStage;
  assigneeStaffId: string | null;
  me: string | null;
  finalCost: string | null;
  costEstimate: string | null;
  clientCharge: string | null;
  staff: StaffOption[];
  contractors: ContractorOption[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<"" | "not_done" | "hand_back" | "costs">("");
  const [cost, setCost] = useState(stage === "staff" ? (finalCost ?? "") : (finalCost ?? costEstimate ?? ""));
  const [charge, setCharge] = useState(clientCharge ?? "");

  async function send(work_order: Record<string, unknown>, after?: () => void) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/tickets/${ticketId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ work_order: { id: jobId, ...work_order } }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        setError(j.error ?? "Couldn't save");
        return;
      }
      setNote("");
      setMode("");
      after?.();
      router.refresh();
    } catch {
      setError("Couldn't save. Check your signal and try again.");
    } finally {
      setBusy(false);
    }
  }

  const takeIt =
    !assigneeStaffId && me && stage !== "done" && stage !== "cancelled" ? (
      <Button type="button" variant="outline" className="min-h-11 w-full" disabled={busy} onClick={() => void send({ action: "assign", assignee_staff_id: me })}>
        {stage === "staff" ? "I'll do it" : "I'll oversee it"}
      </Button>
    ) : null;

  const costFields = (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <Label htmlFor="job-cost">{stage === "staff" ? "Materials £" : "Contractor cost £"}</Label>
        <Input id="job-cost" type="number" step="0.01" inputMode="decimal" className="mt-1 min-h-11 text-base" value={cost} onChange={(e) => setCost(e.target.value)} />
      </div>
      <div>
        <Label htmlFor="job-charge">Charge landlord £</Label>
        <Input
          id="job-charge"
          type="number"
          step="0.01"
          inputMode="decimal"
          placeholder="Same as cost"
          className="mt-1 min-h-11 text-base"
          value={charge}
          onChange={(e) => setCharge(e.target.value)}
        />
      </div>
    </div>
  );

  const bar = (children: React.ReactNode) => (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur md:static md:mt-4 md:border-0 md:bg-transparent md:p-0">
      <div className="mx-auto flex max-w-xl gap-2">{children}</div>
    </div>
  );

  const err = error && <p className="mt-3 text-sm text-destructive">{error}</p>;

  if (stage === "done" || stage === "cancelled") {
    return <p className="mt-4 rounded-xl border bg-muted/30 px-4 py-3 text-sm">This job is {stage === "done" ? "done" : "cancelled"}.</p>;
  }

  if (stage === "needs_contractor") {
    return (
      <section className={box}>
        <h2 className="mb-3 text-base font-semibold">Give out this job</h2>
        <JobWhoForm ticketId={ticketId} jobId={jobId} contractors={contractors} staff={staff} me={me} />
      </section>
    );
  }

  if (stage === "staff") {
    return (
      <>
        {takeIt && <div className="mt-4">{takeIt}</div>}
        <section className={box}>
          <h2 className="text-base font-semibold">{mode === "hand_back" ? "Can't do it" : "What you did"}</h2>
          <label htmlFor="job-note" className="sr-only">
            Note
          </label>
          <textarea
            id="job-note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={mode === "hand_back" ? "Why not? (optional)" : "e.g. Replaced fan, tested, all working"}
            className={area}
          />
          {mode !== "hand_back" && (
            <div className="mt-3 space-y-3">
              <TicketPhotoUpload ticketId={ticketId} />
              {mode === "costs" ? (
                costFields
              ) : (
                <button type="button" className="text-sm text-primary underline-offset-2 hover:underline" onClick={() => setMode("costs")}>
                  Add materials to charge the landlord
                </button>
              )}
            </div>
          )}
          {err}
        </section>
        {mode === "hand_back"
          ? bar(
              <>
                <Button type="button" variant="outline" className="min-h-12 flex-1" onClick={() => setMode("")}>
                  Back
                </Button>
                <Button type="button" className="min-h-12 flex-1" disabled={busy} onClick={() => void send({ action: "hand_back", note })}>
                  Hand it back
                </Button>
              </>
            )
          : bar(
              <>
                <Button type="button" variant="outline" className="min-h-12 flex-1" onClick={() => setMode("hand_back")}>
                  Can&apos;t do it
                </Button>
                <Button
                  type="button"
                  className="min-h-12 flex-1"
                  disabled={busy}
                  onClick={() =>
                    void send({
                      action: "staff_done",
                      note,
                      final_cost: cost === "" ? 0 : Number(cost),
                      client_charge: charge ? Number(charge) : null,
                    })
                  }
                >
                  {busy ? "Saving…" : "Mark done"}
                </Button>
              </>
            )}
      </>
    );
  }

  if (stage === "to_check") {
    return (
      <>
        {takeIt && <div className="mt-4">{takeIt}</div>}
        <section className={box}>
          {mode === "not_done" ? (
            <>
              <h2 className="text-base font-semibold">What still needs doing?</h2>
              <textarea id="job-notdone" rows={3} value={note} onChange={(e) => setNote(e.target.value)} className={area} aria-label="What still needs doing" />
              <p className="mt-1 text-xs text-muted-foreground">The contractor is emailed this and asked to go back.</p>
            </>
          ) : (
            <>
              <h2 className="mb-3 text-base font-semibold">Costs</h2>
              {costFields}
              <p className="mt-2 text-xs text-muted-foreground">Checked raises the contractor&apos;s invoice and charges the landlord.</p>
            </>
          )}
          {err}
        </section>
        {mode === "not_done"
          ? bar(
              <>
                <Button type="button" variant="outline" className="min-h-12 flex-1" onClick={() => setMode("")}>
                  Back
                </Button>
                <Button type="button" className="min-h-12 flex-1" disabled={busy} onClick={() => void send({ action: "not_done", note })}>
                  Send back
                </Button>
              </>
            )
          : bar(
              <>
                <Button type="button" variant="outline" className="min-h-12 flex-1" onClick={() => setMode("not_done")}>
                  Not done
                </Button>
                <Button
                  type="button"
                  className="min-h-12 flex-1"
                  disabled={busy || cost === ""}
                  onClick={() => void send({ action: "complete", final_cost: Number(cost), client_charge: charge ? Number(charge) : null })}
                >
                  {busy ? "Saving…" : "Checked ✓"}
                </Button>
              </>
            )}
      </>
    );
  }

  if (stage === "landlord" || stage === "landlord_declined") {
    return (
      <>
        {takeIt && <div className="mt-4">{takeIt}</div>}
        {err}
        {bar(
          <Button type="button" className="min-h-12 flex-1" disabled={busy} onClick={() => void send({ action: "approve" })}>
            Approve the quote yourself
          </Button>
        )}
      </>
    );
  }

  // Waiting on the contractor, or a visit is booked: nothing to press but taking it on.
  return takeIt ? (
    <>
      <div className="mt-4">{takeIt}</div>
      {err}
    </>
  ) : null;
}
