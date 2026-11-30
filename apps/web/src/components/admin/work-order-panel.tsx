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

interface ContractorOption {
  id: string;
  name: string;
  trade?: string | null;
  email?: string | null;
  /** Insurance or certificate problem from the contractor checks. */
  warning?: string | null;
}

const STATUS_LABEL: Record<string, string> = {
  draft: "Needs a contractor",
  assigned: "With contractor",
  awaiting_approval: "Waiting for landlord",
  approved: "Approved",
  completed: "Complete",
  cancelled: "Cancelled",
};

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

function contractorLabel(c: ContractorOption): string {
  return (
    [c.name, c.trade].filter(Boolean).join(" · ") +
    (c.email ? "" : " (no email)") +
    (c.warning ? " (check paperwork)" : "")
  );
}

function PaperworkWarning({ contractors, id }: { contractors: ContractorOption[]; id: string }) {
  const warning = contractors.find((c) => c.id === id)?.warning;
  if (!warning) return null;
  return (
    <p role="alert" className="mt-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
      {warning} You can still send the job, but check their paperwork first.
    </p>
  );
}

function money(v: string | null): string | null {
  return v == null || v === "" ? null : formatMoney(Number(v));
}

export function WorkOrderPanel({
  ticketId,
  workOrders,
  contractors,
  staff = [],
}: {
  ticketId: string;
  workOrders: WorkOrderRow[];
  contractors: ContractorOption[];
  staff?: StaffOption[];
}) {
  const [showForm, setShowForm] = useState(workOrders.length === 0);

  return (
    <section aria-labelledby="jobs-heading">
      <div className="flex items-center justify-between gap-2">
        <h2 id="jobs-heading" className="text-base font-semibold">
          {workOrders.length > 1 ? "Jobs" : "Job"}
        </h2>
        {!showForm && workOrders.length > 0 && (
          <Button type="button" size="sm" variant="outline" onClick={() => setShowForm(true)}>
            Add another job
          </Button>
        )}
      </div>

      <div className="mt-3 space-y-3">
        {workOrders.map((row) => (
          <JobCard key={row.workOrder.id} ticketId={ticketId} row={row} contractors={contractors} staff={staff} />
        ))}
        {showForm && (
          <NewJobForm
            ticketId={ticketId}
            contractors={contractors}
            staff={staff}
            onDone={() => setShowForm(false)}
            canCancel={workOrders.length > 0}
          />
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
}: {
  ticketId: string;
  row: WorkOrderRow;
  contractors: ContractorOption[];
  staff: StaffOption[];
}) {
  const { workOrder, contractorName, invoice } = row;
  const { patch, busy, error } = usePatch(ticketId);
  const isDone = workOrder.status === "completed" || workOrder.status === "cancelled";
  const hasContractor = Boolean(workOrder.contractorId);
  const emailLines = jobEmailStatus(workOrder.meta as Record<string, unknown> | null);
  const saysDone = emailLines.some((l) => l.text.startsWith("Contractor says done"));

  const [changing, setChanging] = useState(!hasContractor);
  const [pick, setPick] = useState(workOrder.contractorId ?? "");
  const [visit, setVisit] = useState(toLocalInput(workOrder.scheduledFor));
  const [finishing, setFinishing] = useState(saysDone);
  const [cost, setCost] = useState(workOrder.finalCost ?? workOrder.costEstimate ?? "");
  const [charge, setCharge] = useState(workOrder.clientCharge ?? "");

  const cost$ = Number(workOrder.finalCost ?? workOrder.costEstimate ?? 0);
  const billed = Number(workOrder.clientCharge ?? 0) || cost$;
  const visitChanged = visit !== toLocalInput(workOrder.scheduledFor);

  return (
    <article className={cn("rounded-xl border bg-card", saysDone && !isDone && "border-amber-300 dark:border-amber-700")}>
      {/* Who and status */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Contractor</p>
          <p className="mt-0.5 truncate text-base font-semibold">{contractorName ?? "None yet"}</p>
        </div>
        <StatusBadge status={STATUS_LABEL[workOrder.status] ?? workOrder.status} tone={
          workOrder.status === "completed" || workOrder.status === "approved"
            ? "success"
            : workOrder.status === "awaiting_approval" || workOrder.status === "draft"
              ? "warning"
              : "info"
        } />
      </div>

      <div className="space-y-4 px-4 py-3">
        {/* Pick or change contractor */}
        {!isDone && (changing || !hasContractor) && (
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
                    ? "text-amber-800 dark:text-amber-300"
                    : line.tone === "ok"
                      ? "text-emerald-700 dark:text-emerald-400"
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
            <dt className="text-xs text-muted-foreground">Visit</dt>
            <dd className="font-medium">{workOrder.scheduledFor ? visitLabel(workOrder.scheduledFor) : "Not booked"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Quote</dt>
            <dd className="font-medium">{money(workOrder.costEstimate) ?? "None yet"}</dd>
          </div>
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
              <Label htmlFor={`visit-${workOrder.id}`}>{workOrder.scheduledFor ? "Move the visit" : "Book the visit"}</Label>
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
                  Save visit
                </Button>
              </div>
              {hasContractor && <p className="mt-1 text-xs text-muted-foreground">The contractor is emailed the new time.</p>}
            </div>

            {staff.length > 0 && (
              <JobAssigneeSelect ticketId={ticketId} workOrderId={workOrder.id} value={workOrder.assigneeStaffId} staff={staff} />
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
                  variant={saysDone ? "default" : "outline"}
                  className="min-h-11"
                  onClick={() => setFinishing(true)}
                >
                  Complete job…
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
            </div>

            {finishing && (
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="text-sm font-medium">Complete the job</p>
                <p className="mt-0.5 text-xs text-muted-foreground">This raises the contractor&apos;s invoice and charges the landlord.</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor={`final-${workOrder.id}`}>Contractor cost £</Label>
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
                    disabled={busy || cost === ""}
                    onClick={() =>
                      void patch({
                        work_order: {
                          action: "complete",
                          id: workOrder.id,
                          final_cost: Number(cost),
                          client_charge: charge ? Number(charge) : null,
                        },
                      })
                    }
                  >
                    Complete job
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

function NewJobForm({
  ticketId,
  contractors,
  staff,
  onDone,
  canCancel,
}: {
  ticketId: string;
  contractors: ContractorOption[];
  staff: StaffOption[];
  onDone: () => void;
  canCancel: boolean;
}) {
  const { patch, busy, error } = usePatch(ticketId);
  const [contractorId, setContractorId] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [estimate, setEstimate] = useState("");
  const [visit, setVisit] = useState("");
  const [more, setMore] = useState(false);

  return (
    <div className="rounded-xl border border-dashed bg-card p-4">
      <p className="text-sm font-medium">{canCancel ? "New job" : "Send this repair to a contractor"}</p>
      <div className="mt-3 space-y-3">
        <div>
          <Label htmlFor="wo_contractor">Contractor</Label>
          <select
            id="wo_contractor"
            value={contractorId}
            onChange={(e) => setContractorId(e.target.value)}
            className="mt-1 min-h-11 w-full rounded-md border bg-background px-3 py-2 text-sm"
          >
            <option value="">Choose…</option>
            {contractors.map((c) => (
              <option key={c.id} value={c.id}>
                {contractorLabel(c)}
              </option>
            ))}
          </select>
          <PaperworkWarning contractors={contractors} id={contractorId} />
          <p className="mt-1 text-xs text-muted-foreground">
            {contractors.length ? "They get the job by email straight away. " : "You haven't added any contractors yet. "}
            <Link href="/contractors" className="underline">
              Add a contractor
            </Link>
          </p>
        </div>

        {more ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="wo_visit">Visit (if already agreed)</Label>
              <Input id="wo_visit" type="datetime-local" className="mt-1 min-h-11" value={visit} onChange={(e) => setVisit(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="wo_estimate">Quote £ (if known)</Label>
              <Input
                id="wo_estimate"
                type="number"
                step="0.01"
                inputMode="decimal"
                className="mt-1 min-h-11"
                value={estimate}
                onChange={(e) => setEstimate(e.target.value)}
              />
            </div>
            {staff.length > 0 && (
              <div className="sm:col-span-2">
                <Label htmlFor="wo_assignee">Staff member responsible</Label>
                <select
                  id="wo_assignee"
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-md border bg-background px-3 py-2 text-sm"
                >
                  <option value="">Nobody yet</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        ) : (
          <button type="button" className="text-sm text-primary underline-offset-2 hover:underline" onClick={() => setMore(true)}>
            Add a visit time, quote or staff member
          </button>
        )}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="min-h-11"
            disabled={busy}
            onClick={async () => {
              const ok = await patch({
                work_order: {
                  action: "create",
                  contractor_id: contractorId || null,
                  assignee_staff_id: assigneeId || null,
                  cost_estimate: estimate ? Number(estimate) : null,
                  scheduled_for: visit ? new Date(visit).toISOString() : null,
                },
              });
              if (ok) onDone();
            }}
          >
            {busy ? "Saving…" : contractorId ? "Send job" : "Save job without a contractor"}
          </Button>
          {canCancel && (
            <Button type="button" variant="ghost" className="min-h-11" onClick={onDone}>
              Cancel
            </Button>
          )}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </div>
  );
}
