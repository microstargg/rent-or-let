"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/admin/admin-page";
import { JobAssigneeSelect, type StaffOption } from "@/components/admin/assignee-select";
import { cn, formatMoney } from "@/lib/utils";
import { jobEmailStatus } from "@/lib/maintenance/job-email-status";
import { JOB_STAGE_LABEL, JOB_STAGE_TONE, jobStage } from "@/lib/maintenance/job-stage";
import {
  JobWhoForm,
  PaperworkWarning,
  contractorLabel,
  type ContractorOption,
} from "@/components/admin/job-who-form";

interface WorkOrderRow {
  workOrder: {
    id: string;
    status: string;
    contractorId?: string | null;
    assigneeStaffId: string | null;
    scheduledFor: Date | null;
    costEstimate: string | null;
    finalCost: string | null;
    clientCharge: string | null;
    meta?: unknown;
  };
  contractorName: string | null;
  invoice: {
    id: string;
    amount: string;
    dueDate: string;
    status: string;
  } | null;
}

/** datetime-local value in UK time. */
function toLocalInput(d: Date | string | null): string {
  if (!d) return "";
  const date = new Date(d);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function visitLabel(d: Date | string): string {
  return new Date(d).toLocaleString("en-GB", {
    timeZone: "Europe/London",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function money(v: string | null): string | null {
  return v == null || v === "" ? null : formatMoney(Number(v));
}

export function WorkOrderPanel({
  ticketId,
  workOrders,
  contractors,
  staff = [],
  me = null,
  closed = false,
}: {
  ticketId: string;
  workOrders: WorkOrderRow[];
  contractors: ContractorOption[];
  staff?: StaffOption[];
  me?: string | null;
  closed?: boolean;
}) {
  const [showForm, setShowForm] = useState(workOrders.length === 0 && !closed);

  return (
    <section aria-labelledby="jobs-heading">
      <div className="flex items-center justify-between gap-2">
        <h2 id="jobs-heading" className="text-base font-semibold">
          {workOrders.length > 1 ? "Jobs" : "Job"}
        </h2>
        {!showForm && workOrders.length > 0 && (
          <Button type="button" size="sm" variant="outline" onClick={() => setShowForm(true)}>
            Add a job
          </Button>
        )}
      </div>

      <div className="mt-3 space-y-3">
        {workOrders.map((row) => (
          <JobCard key={row.workOrder.id} ticketId={ticketId} row={row} contractors={contractors} staff={staff} me={me} />
        ))}
        {showForm && (
          <div className="rounded-xl border border-dashed bg-card p-4">
            <p className="mb-3 text-sm font-medium">{workOrders.length ? "New job" : "Give out the job"}</p>
            <JobWhoForm
              ticketId={ticketId}
              contractors={contractors}
              staff={staff}
              me={me}
              extras
              onDone={() => setShowForm(false)}
              onCancel={workOrders.length ? () => setShowForm(false) : undefined}
            />
          </div>
        )}
      </div>
    </section>
  );
}

function usePatch(ticketId: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function patch(body: unknown): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/tickets/${ticketId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string; reason?: string };
        setError(j.error ?? (j.reason === "no-email" ? "This contractor has no email address" : "Couldn't save"));
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setError("Couldn't save");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { patch, busy, error };
}

function JobCard({
  ticketId,
  row,
  contractors,
  staff,
  me,
}: {
  ticketId: string;
  row: WorkOrderRow;
  contractors: ContractorOption[];
  staff: StaffOption[];
  me: string | null;
}) {
  const { workOrder, contractorName, invoice } = row;
  const { patch, busy, error } = usePatch(ticketId);
  const isDone = workOrder.status === "completed" || workOrder.status === "cancelled";
  const hasContractor = Boolean(workOrder.contractorId);
  const stage = jobStage({ ...workOrder, contractorId: workOrder.contractorId ?? null });
  const staffJob = stage === "staff";
  const staffName = workOrder.assigneeStaffId ? (staff.find((s) => s.id === workOrder.assigneeStaffId)?.name ?? "Former staff") : null;
  const emailLines = jobEmailStatus(workOrder.meta as Record<string, unknown> | null);
  const saysDone = stage === "to_check";

  const [changing, setChanging] = useState(!hasContractor && !staffJob);
  const [toStaff, setToStaff] = useState(false);
  const [sendingBack, setSendingBack] = useState(false);
  const [note, setNote] = useState("");
  const [pick, setPick] = useState(workOrder.contractorId ?? "");
  const [visit, setVisit] = useState(toLocalInput(workOrder.scheduledFor));
  const [finishing, setFinishing] = useState(saysDone);
  const [cost, setCost] = useState(staffJob ? (workOrder.finalCost ?? "") : (workOrder.finalCost ?? workOrder.costEstimate ?? ""));
  const [charge, setCharge] = useState(workOrder.clientCharge ?? "");

  const cost$ = Number(workOrder.finalCost ?? workOrder.costEstimate ?? 0);
  const billed = Number(workOrder.clientCharge ?? 0) || cost$;
  const visitChanged = visit !== toLocalInput(workOrder.scheduledFor);

  return (
    <article className={cn("rounded-xl border bg-card", saysDone && !isDone && "border-amber-300")}>
      {/* Who and status */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{staffJob ? "Staff job" : "Contractor"}</p>
          <p className="mt-0.5 truncate text-base font-semibold">
            {staffJob ? (workOrder.assigneeStaffId === me ? "You" : (staffName ?? "Nobody yet")) : (contractorName ?? "None yet")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!isDone && (
            <Link href={`/jobs/${workOrder.id}`} className="text-xs font-medium text-primary hover:underline">
              Job screen
            </Link>
          )}
          <StatusBadge status={JOB_STAGE_LABEL[stage]} tone={JOB_STAGE_TONE[stage]} />
        </div>
      </div>

      <div className="space-y-4 px-4 py-3">
        {/* Pick or change contractor */}
        {!isDone && !staffJob && toStaff && (
          <div className="rounded-lg bg-muted/40 p-3">
            <JobWhoForm
              ticketId={ticketId}
              jobId={workOrder.id}
              contractors={contractors}
              staff={staff}
              me={me}
              onDone={() => setToStaff(false)}
              onCancel={() => setToStaff(false)}
            />
          </div>
        )}

        {!isDone && !staffJob && !toStaff && (changing || !hasContractor) && (
          <div className="rounded-lg bg-muted/40 p-3">
            <Label htmlFor={`pick-${workOrder.id}`}>{hasContractor ? "Change contractor" : "Pick a contractor"}</Label>
            <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
              <select
                id={`pick-${workOrder.id}`}
                value={pick}
                onChange={(e) => setPick(e.target.value)}
                className="min-h-11 min-w-0 flex-1 rounded-md border bg-background px-3 py-2 text-sm"
              >
                <option value="">Choose…</option>
                {contractors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {contractorLabel(c)}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                className="min-h-11"
                disabled={busy || !pick || pick === workOrder.contractorId}
                onClick={async () => {
                  if (await patch({ work_order: { action: "set_contractor", id: workOrder.id, contractor_id: pick } })) setChanging(false);
                }}
              >
                {busy ? "Sending…" : "Send job"}
              </Button>
              {hasContractor && (
                <Button type="button" variant="ghost" className="min-h-11" onClick={() => setChanging(false)}>
                  Cancel
                </Button>
              )}
            </div>
            <PaperworkWarning contractors={contractors} id={pick} />
            <p className="mt-1.5 text-xs text-muted-foreground">
              They get the job by email and can reply to accept, decline or say it&apos;s done.{" "}
              <Link href="/contractors" className="underline">
                Add a contractor
              </Link>
              {" · "}
              <button type="button" className="underline" onClick={() => setToStaff(true)}>
                Staff will do it instead
              </button>
            </p>
          </div>
        )}

        {/* Email trail */}
        {emailLines.length > 0 && (
          <ul className="space-y-1">
            {emailLines.map((line) => (
              <li
                key={line.text}
                className={cn(
                  "flex gap-2 text-sm",
                  line.tone === "warn"
                    ? "text-amber-800"
                    : line.tone === "ok"
                      ? "text-emerald-700"
                      : "text-muted-foreground"
                )}
              >
                <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-current" />
                {line.text}
              </li>
            ))}
          </ul>
        )}

        {/* Facts */}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">{staffJob ? "When" : "Visit"}</dt>
            <dd className="font-medium">{workOrder.scheduledFor ? visitLabel(workOrder.scheduledFor) : "Not booked"}</dd>
          </div>
          {!staffJob && (
            <div>
              <dt className="text-xs text-muted-foreground">Quote</dt>
              <dd className="font-medium">{money(workOrder.costEstimate) ?? "None yet"}</dd>
            </div>
          )}
          {(workOrder.finalCost || workOrder.clientCharge) && (
            <>
              <div>
                <dt className="text-xs text-muted-foreground">Contractor cost</dt>
                <dd className="font-medium">{money(workOrder.finalCost) ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Charge landlord</dt>
                <dd className="font-medium">
                  {money(workOrder.clientCharge) ?? "Same as cost"}
                  {cost$ > 0 && billed !== cost$ && (
                    <span className="ml-1 text-xs font-normal text-muted-foreground">margin {formatMoney(billed - cost$)}</span>
                  )}
                </dd>
              </div>
            </>
          )}
          {invoice && (
            <div className="col-span-2">
              <dt className="text-xs text-muted-foreground">Invoice</dt>
              <dd className="font-medium">
                {formatMoney(Number(invoice.amount))} · {invoice.status.replaceAll("_", " ")}
              </dd>
            </div>
          )}
        </dl>

        {!isDone && (
          <>
            {/* Visit */}
            <div>
              <Label htmlFor={`visit-${workOrder.id}`}>
                {staffJob ? (workOrder.scheduledFor ? "Change the date" : "Set a date") : workOrder.scheduledFor ? "Move the visit" : "Book the visit"}
              </Label>
              <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
                <Input
                  id={`visit-${workOrder.id}`}
                  type="datetime-local"
                  className="min-h-11 flex-1"
                  value={visit}
                  onChange={(e) => setVisit(e.target.value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={busy || !visitChanged}
                  onClick={() =>
                    void patch({
                      work_order: {
                        action: "schedule",
                        id: workOrder.id,
                        scheduled_for: visit ? new Date(visit).toISOString() : null,
                      },
                    })
                  }
                >
                  Save
                </Button>
              </div>
              {hasContractor && <p className="mt-1 text-xs text-muted-foreground">The contractor is emailed the new time.</p>}
            </div>

            {staff.length > 0 && (
              <JobAssigneeSelect
                ticketId={ticketId}
                workOrderId={workOrder.id}
                value={workOrder.assigneeStaffId}
                staff={staff}
                label={staffJob ? "Doing it" : "Overseen by"}
              />
            )}

            {/* Actions */}
            <div className="flex flex-wrap gap-2 border-t pt-3">
              {workOrder.status === "awaiting_approval" && (
                <Button
                  type="button"
                  className="min-h-11"
                  disabled={busy}
                  onClick={() => void patch({ work_order: { action: "approve", id: workOrder.id } })}
                >
                  Approve quote
                </Button>
              )}
              {!finishing && (
                <Button
                  type="button"
                  variant={saysDone || staffJob ? "default" : "outline"}
                  className="min-h-11"
                  onClick={() => setFinishing(true)}
                >
                  {staffJob ? "Mark done…" : saysDone ? "Checked, complete…" : "Complete job…"}
                </Button>
              )}
              {saysDone && !sendingBack && (
                <Button type="button" variant="outline" className="min-h-11" onClick={() => setSendingBack(true)}>
                  Not done
                </Button>
              )}
              {hasContractor && !changing && (
                <Button type="button" variant="ghost" className="min-h-11" onClick={() => setChanging(true)}>
                  Change contractor
                </Button>
              )}
              {hasContractor && (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11"
                  disabled={busy}
                  onClick={() => void patch({ work_order: { action: "resend", id: workOrder.id } })}
                >
                  Resend job email
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 text-muted-foreground"
                disabled={busy}
                onClick={() => void patch({ work_order: { action: "cancel", id: workOrder.id } })}
              >
                Cancel job
              </Button>
            </div>

            {sendingBack && (
              <div className="rounded-lg border bg-muted/30 p-3">
                <Label htmlFor={`notdone-${workOrder.id}`}>What still needs doing?</Label>
                <textarea
                  id={`notdone-${workOrder.id}`}
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-base sm:text-sm"
                />
                <p className="mt-1 text-xs text-muted-foreground">The contractor is emailed this and asked to go back.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    className="min-h-11"
                    disabled={busy}
                    onClick={async () => {
                      if (await patch({ work_order: { action: "not_done", id: workOrder.id, note } })) {
                        setSendingBack(false);
                        setNote("");
                      }
                    }}
                  >
                    Send back to contractor
                  </Button>
                  <Button type="button" variant="ghost" className="min-h-11" onClick={() => setSendingBack(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            {finishing && (
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="text-sm font-medium">{staffJob ? "Mark the job done" : "Complete the job"}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {staffJob
                    ? "Add a cost only if there were materials to charge the landlord for."
                    : "This raises the contractor's invoice and charges the landlord."}
                </p>
                {staffJob && (
                  <div className="mt-3">
                    <Label htmlFor={`donenote-${workOrder.id}`}>What you did (optional)</Label>
                    <textarea
                      id={`donenote-${workOrder.id}`}
                      rows={2}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-base sm:text-sm"
                    />
                  </div>
                )}
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor={`final-${workOrder.id}`}>{staffJob ? "Materials £" : "Contractor cost £"}</Label>
                    <Input
                      id={`final-${workOrder.id}`}
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      className="mt-1 min-h-11"
                      value={cost}
                      onChange={(e) => setCost(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor={`charge-${workOrder.id}`}>Charge landlord £</Label>
                    <Input
                      id={`charge-${workOrder.id}`}
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      className="mt-1 min-h-11"
                      placeholder="Same as cost"
                      value={charge}
                      onChange={(e) => setCharge(e.target.value)}
                    />
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    className="min-h-11"
                    disabled={busy || (!staffJob && cost === "")}
                    onClick={() =>
                      void patch({
                        work_order: staffJob
                          ? {
                              action: "staff_done",
                              id: workOrder.id,
                              final_cost: cost === "" ? 0 : Number(cost),
                              client_charge: charge ? Number(charge) : null,
                              note,
                            }
                          : {
                              action: "complete",
                              id: workOrder.id,
                              final_cost: Number(cost),
                              client_charge: charge ? Number(charge) : null,
                            },
                      })
                    }
                  >
                    {staffJob ? "Mark done" : "Complete job"}
                  </Button>
                  <Button type="button" variant="ghost" className="min-h-11" onClick={() => setFinishing(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </article>
  );
}
