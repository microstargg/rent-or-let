"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { StaffOption } from "@/components/admin/assignee-select";
import { cn } from "@/lib/utils";

export interface ContractorOption {
  id: string;
  name: string;
  trade?: string | null;
  email?: string | null;
  /** Insurance or certificate problem from the contractor checks. */
  warning?: string | null;
}

export function contractorLabel(c: ContractorOption): string {
  return (
    [c.name, c.trade].filter(Boolean).join(" · ") +
    (c.email ? "" : " (no email)") +
    (c.warning ? " (check paperwork)" : "")
  );
}

export function PaperworkWarning({ contractors, id }: { contractors: ContractorOption[]; id: string }) {
  const warning = contractors.find((c) => c.id === id)?.warning;
  if (!warning) return null;
  return (
    <p role="alert" className="mt-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      {warning} You can still send the job, but check their paperwork first.
    </p>
  );
}

export interface JobWhoValue {
  doer: "staff" | "contractor";
  contractorId: string;
  /** Staff job: who does it. Contractor job: who oversees it. */
  staffId: string;
}

export function emptyJobWho(me: string | null): JobWhoValue {
  return { doer: "contractor", contractorId: "", staffId: me ?? "" };
}

export function jobWhoReady(v: JobWhoValue): boolean {
  return v.doer === "staff" ? Boolean(v.staffId) : Boolean(v.contractorId);
}

const selectClass = "mt-1 min-h-11 w-full rounded-md border bg-background px-3 py-2 text-base sm:text-sm";

/** "Who's doing it?": a member of staff, or a contractor with a member of staff overseeing. */
export function JobWhoFields({
  value,
  onChange,
  contractors,
  staff,
  me,
  idPrefix = "job",
}: {
  value: JobWhoValue;
  onChange: (v: JobWhoValue) => void;
  contractors: ContractorOption[];
  staff: StaffOption[];
  me: string | null;
  idPrefix?: string;
}) {
  const staffName = (s: StaffOption) => (s.id === me ? `${s.name} (you)` : s.name);
  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="text-sm font-medium">Who&apos;s doing it?</legend>
        <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
          {(
            [
              { key: "staff", title: "A member of staff", body: "They go and do it, then mark it done." },
              { key: "contractor", title: "A contractor", body: "Emailed the job. They reply to accept, decline or say it's done." },
            ] as const
          ).map((o) => (
            <label
              key={o.key}
              className={cn(
                "flex cursor-pointer gap-2 rounded-lg border p-3 text-sm",
                value.doer === o.key ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/40"
              )}
            >
              <input
                type="radio"
                name={`${idPrefix}-doer`}
                value={o.key}
                checked={value.doer === o.key}
                onChange={() => onChange({ ...value, doer: o.key })}
                className="mt-1"
              />
              <span>
                <span className="block font-medium">{o.title}</span>
                <span className="text-muted-foreground">{o.body}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {value.doer === "contractor" && (
        <div>
          <Label htmlFor={`${idPrefix}-contractor`}>Contractor</Label>
          <select
            id={`${idPrefix}-contractor`}
            value={value.contractorId}
            onChange={(e) => onChange({ ...value, contractorId: e.target.value })}
            className={selectClass}
          >
            <option value="">Choose…</option>
            {contractors.map((c) => (
              <option key={c.id} value={c.id}>
                {contractorLabel(c)}
              </option>
            ))}
          </select>
          <PaperworkWarning contractors={contractors} id={value.contractorId} />
          {!contractors.length && (
            <p className="mt-1 text-xs text-muted-foreground">
              You haven&apos;t added any contractors yet.{" "}
              <Link href="/contractors" className="underline">
                Add a contractor
              </Link>
            </p>
          )}
        </div>
      )}

      {staff.length > 0 && (
        <div>
          <Label htmlFor={`${idPrefix}-staff`}>{value.doer === "staff" ? "Who" : "Overseen by"}</Label>
          <select
            id={`${idPrefix}-staff`}
            value={value.staffId}
            onChange={(e) => onChange({ ...value, staffId: e.target.value })}
            className={selectClass}
          >
            {value.doer === "staff" ? <option value="">Choose…</option> : <option value="">Nobody yet</option>}
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {staffName(s)}
              </option>
            ))}
          </select>
          {value.doer === "contractor" && (
            <p className="mt-1 text-xs text-muted-foreground">They check the work when the contractor says it&apos;s done.</p>
          )}
        </div>
      )}
    </div>
  );
}

/** Give out a job on a ticket: a new one, or an existing job with nobody on it. */
export function JobWhoForm({
  ticketId,
  jobId,
  contractors,
  staff,
  me,
  extras = false,
  onDone,
  onCancel,
}: {
  ticketId: string;
  /** Set to change who does an existing job. */
  jobId?: string;
  contractors: ContractorOption[];
  staff: StaffOption[];
  me: string | null;
  /** Show the optional visit time and quote. */
  extras?: boolean;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [who, setWho] = useState<JobWhoValue>(emptyJobWho(me));
  const [more, setMore] = useState(false);
  const [visit, setVisit] = useState("");
  const [estimate, setEstimate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    const base = {
      doer: who.doer,
      contractor_id: who.doer === "contractor" ? who.contractorId || null : null,
      assignee_staff_id: who.staffId || null,
    };
    const work_order = jobId
      ? { action: "set_doer", id: jobId, ...base }
      : {
          action: "create",
          ...base,
          cost_estimate: estimate ? Number(estimate) : null,
          scheduled_for: visit ? new Date(visit).toISOString() : null,
        };
    try {
      const res = await fetch(`/api/admin/tickets/${ticketId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ work_order }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string; reason?: string };
        setError(j.error ?? (j.reason === "no-email" ? "This contractor has no email address" : "Couldn't save"));
        return;
      }
      router.refresh();
      onDone?.();
    } catch {
      setError("Couldn't save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <JobWhoFields value={who} onChange={setWho} contractors={contractors} staff={staff} me={me} idPrefix={jobId ? `job-${jobId}` : "new-job"} />

      {extras &&
        (more ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="wo_visit">{who.doer === "staff" ? "When (if known)" : "Visit (if already agreed)"}</Label>
              <Input id="wo_visit" type="datetime-local" className="mt-1 min-h-11" value={visit} onChange={(e) => setVisit(e.target.value)} />
            </div>
            {who.doer === "contractor" && (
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
            )}
          </div>
        ) : (
          <button type="button" className="text-sm text-primary underline-offset-2 hover:underline" onClick={() => setMore(true)}>
            {who.doer === "staff" ? "Add a date" : "Add a visit time or quote"}
          </button>
        ))}

      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-11 flex-1 sm:flex-none" disabled={busy || !jobWhoReady(who)} onClick={() => void submit()}>
          {busy ? "Saving…" : who.doer === "staff" ? "Give job" : "Send job"}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" className="min-h-11" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
