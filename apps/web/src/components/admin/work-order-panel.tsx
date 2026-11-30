"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBadge } from "@/components/admin/admin-page";
import { JobAssigneeSelect, type StaffOption } from "@/components/admin/assignee-select";
import { formatMoney, formatDay } from "@/lib/utils";
import { jobEmailStatus } from "@/lib/maintenance/job-email-status";

interface WorkOrderRow {
  workOrder: {
    id: string;
    status: string;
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

export function WorkOrderPanel({
  ticketId,
  workOrders,
  contractors,
  staff = [],
}: {
  ticketId: string;
  workOrders: WorkOrderRow[];
  contractors: { id: string; name: string; warning?: string | null }[];
  staff?: StaffOption[];
}) {
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const [contractorId, setContractorId] = useState(contractors[0]?.id ?? "");
  const [assigneeId, setAssigneeId] = useState("");
  const [estimate, setEstimate] = useState("");
  const [charge, setCharge] = useState("");
  const [scheduledFor, setScheduledFor] = useState("");
  const [finalCosts, setFinalCosts] = useState<Record<string, string>>({});
  const [charges, setCharges] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  async function patch(body: unknown) {
    setLoading(true);
    try {
      await fetch(`/api/admin/tickets/${ticketId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Jobs</h2>
        {!showForm && (
          <Button type="button" size="sm" variant="outline" onClick={() => setShowForm(true)}>
            Add job
          </Button>
        )}
      </div>

      <div className="mt-3 space-y-3">
        {workOrders.map(({ workOrder, contractorName, invoice }) => {
          const costValue =
            finalCosts[workOrder.id] ??
            workOrder.finalCost ??
            workOrder.costEstimate ??
            "";
          const chargeValue = charges[workOrder.id] ?? workOrder.clientCharge ?? "";
          const cost = Number(workOrder.finalCost ?? workOrder.costEstimate ?? 0);
          const billed = Number(workOrder.clientCharge ?? 0) || cost;
          const isDone =
            workOrder.status === "completed" || workOrder.status === "cancelled";

          return (
            <div key={workOrder.id} className="rounded-xl border p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{contractorName ?? "Unassigned"}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {workOrder.costEstimate && `Est £${workOrder.costEstimate}`}
                    {workOrder.finalCost && ` · Contractor £${workOrder.finalCost}`}
                    {workOrder.clientCharge && ` · Client £${workOrder.clientCharge}`}
                    {cost > 0 && billed !== cost && ` · Margin ${formatMoney((billed - cost))}`}
                    {workOrder.scheduledFor &&
                      ` · ${formatDay(workOrder.scheduledFor)}`}
                  </p>
                  {jobEmailStatus(workOrder.meta as Record<string, unknown> | null).map((line) => (
                    <p
                      key={line.text}
                      className={
                        line.tone === "warn"
                          ? "mt-1 text-xs font-medium text-amber-700 dark:text-amber-400"
                          : line.tone === "ok"
                            ? "mt-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"
                            : "mt-1 text-xs text-muted-foreground"
                      }
                    >
                      {line.text}
                    </p>
                  ))}
                  {invoice && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Invoice {formatMoney(Number(invoice.amount))} · {formatDay(invoice.dueDate)} ·{" "}
                      {invoice.status.replaceAll("_", " ")}
                    </p>
                  )}
                </div>
                <StatusBadge status={workOrder.status} />
              </div>

              {!isDone && staff.length > 0 && (
                <JobAssigneeSelect
                  ticketId={ticketId}
                  workOrderId={workOrder.id}
                  value={workOrder.assigneeStaffId}
                  staff={staff}
                />
              )}

              {!isDone && (
                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
                  {workOrder.status === "awaiting_approval" && (
                    <Button
                      type="button"
                      className="min-h-11"
                      disabled={loading}
                      onClick={() =>
                        patch({
                          work_order: { action: "approve", id: workOrder.id },
                        })
                      }
                    >
                      Approve
                    </Button>
                  )}
                  <div className="min-w-[8rem] flex-1">
                    <Label htmlFor={`final-${workOrder.id}`}>Contractor £</Label>
                    <Input
                      id={`final-${workOrder.id}`}
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      className="mt-1 min-h-11"
                      value={costValue}
                      onChange={(e) =>
                        setFinalCosts((prev) => ({
                          ...prev,
                          [workOrder.id]: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="min-w-[8rem] flex-1">
                    <Label htmlFor={`charge-${workOrder.id}`}>Charge client £</Label>
                    <Input
                      id={`charge-${workOrder.id}`}
                      type="number"
                      step="0.01"
                      inputMode="decimal"
                      className="mt-1 min-h-11"
                      placeholder="Same as cost"
                      value={chargeValue}
                      onChange={(e) =>
                        setCharges((prev) => ({
                          ...prev,
                          [workOrder.id]: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <Button
                    type="button"
                    className="min-h-11"
                    disabled={loading}
                    onClick={() =>
                      patch({
                        work_order: {
                          action: "complete",
                          id: workOrder.id,
                          final_cost: Number(
                            costValue || workOrder.costEstimate || 0
                          ),
                          client_charge: chargeValue ? Number(chargeValue) : null,
                        },
                      })
                    }
                  >
                    Complete
                  </Button>
                </div>
              )}
            </div>
          );
        })}
        {!workOrders.length && (
          <p className="text-sm text-muted-foreground">No jobs yet</p>
        )}
      </div>

      {showForm && (
      <div className="mt-3 space-y-3 rounded-xl border p-4">
          <p className="text-sm font-medium">New job</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor="wo_contractor">Contractor</Label>
              <select
                id="wo_contractor"
                value={contractorId}
                onChange={(e) => setContractorId(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-md border px-3 py-2 text-sm"
              >
                <option value="">Unassigned</option>
                {contractors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.warning ? `${c.name} (check paperwork)` : c.name}
                  </option>
                ))}
              </select>
              {contractors.find((c) => c.id === contractorId)?.warning && (
                <p role="alert" className="mt-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
                  {contractors.find((c) => c.id === contractorId)?.warning} You can still send the job, but check their paperwork first.
                </p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                Missing someone?{" "}
                <Link href="/contractors" className="underline">
                  Add contractors
                </Link>
              </p>
            </div>
            {staff.length > 0 && (
              <div className="sm:col-span-2">
                <Label htmlFor="wo_assignee">Staff member responsible</Label>
                <select
                  id="wo_assignee"
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded-md border px-3 py-2 text-sm"
                >
                  <option value="">Nobody yet</option>
                  {staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-muted-foreground">
                  They get a notification and see it in My jobs and their morning email.
                </p>
              </div>
            )}
            <div>
              <Label htmlFor="wo_estimate">Contractor estimate (£)</Label>
              <Input
                id="wo_estimate"
                type="number"
                step="0.01"
                inputMode="decimal"
                className="mt-1 min-h-11"
                placeholder="0.00"
                value={estimate}
                onChange={(e) => setEstimate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="wo_charge">Charge client (£)</Label>
              <Input
                id="wo_charge"
                type="number"
                step="0.01"
                inputMode="decimal"
                className="mt-1 min-h-11"
                placeholder="Same as cost"
                value={charge}
                onChange={(e) => setCharge(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="wo_schedule">Schedule</Label>
              <Input
                id="wo_schedule"
                type="date"
                className="mt-1 min-h-11"
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
              />
            </div>
          </div>
          <Button
            type="button"
            className="min-h-11 w-full sm:w-auto"
            disabled={loading}
            onClick={() => {
              void patch({
                work_order: {
                  action: "create",
                  contractor_id: contractorId || null,
                  assignee_staff_id: assigneeId || null,
                  cost_estimate: estimate ? Number(estimate) : null,
                  client_charge: charge ? Number(charge) : null,
                  scheduled_for: scheduledFor || null,
                },
              }).then(() => {
                setEstimate("");
                setCharge("");
                setScheduledFor("");
                setAssigneeId("");
                setShowForm(false);
              });
            }}
          >
            Save job
          </Button>
          <Button type="button" variant="ghost" className="min-h-11" onClick={() => setShowForm(false)}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}
