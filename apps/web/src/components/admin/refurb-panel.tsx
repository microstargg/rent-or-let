"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/admin/admin-page";
import { formatMoney } from "@/lib/utils";

export interface RefurbProjectItem {
  id: string;
  title: string;
  scope: string | null;
  budget: number | null;
  status: string;
  payFromFund: boolean;
  upfront: Upfront | null;
  advanced: number;
  owed: number;
  targetDate: string | null;
  decision: { action: string; at: string; via: string; by: string; note?: string | null; upfront?: Upfront | null } | null;
  sentAt: string | null;
  quoted: number;
  spent: number;
  jobs: { ticketId: string; summary: string; status: string }[];
}

export interface Upfront {
  recovery: "all" | "fixed";
  amount: number | null;
}

/** Rough months to repay from rent; null when there's nothing to go on. */
function repayMonths(amount: number, terms: Upfront, rentPcm: number): number | null {
  const perMonth = terms.recovery === "fixed" ? Math.min(terms.amount ?? 0, rentPcm || Infinity) : rentPcm * 0.88;
  if (!(amount > 0)) return 0;
  return perMonth > 0 && Number.isFinite(perMonth) ? Math.ceil(amount / perMonth - 1e-9) : null;
}

function upfrontText(t: Upfront): string {
  return t.recovery === "all"
    ? "Agency pays the contractors up front, then keeps the rent due to the landlord until repaid"
    : `Agency pays the contractors up front, then takes up to ${formatMoney(t.amount ?? 0)} from each rent payment until repaid`;
}

/** "Agency pays up front" choice, with the repayment terms the landlord will be asked to agree to. */
function UpfrontFields({
  value,
  onChange,
  budget,
  rentPcm,
  idPrefix,
}: {
  value: Upfront | null;
  onChange: (v: Upfront | null) => void;
  budget: number | null;
  rentPcm: number;
  idPrefix: string;
}) {
  const months = value && budget ? repayMonths(budget, value, rentPcm) : null;
  return (
    <div className="space-y-2 sm:col-span-2">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked ? { recovery: "all", amount: null } : null)}
        />
        Agency pays the contractors up front, repaid from the landlord&apos;s rent
      </label>
      {value && (
        <div className="grid gap-2 pl-6 sm:grid-cols-2">
          <div>
            <Label htmlFor={`${idPrefix}_rec`}>Repaid from rent</Label>
            <select
              id={`${idPrefix}_rec`}
              className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={value.recovery}
              onChange={(e) => onChange({ recovery: e.target.value as Upfront["recovery"], amount: value.amount })}
            >
              <option value="all">All of it until repaid</option>
              <option value="fixed">A set amount from each payment</option>
            </select>
          </div>
          {value.recovery === "fixed" && (
            <div>
              <Label htmlFor={`${idPrefix}_amt`}>Amount £ per rent payment</Label>
              <Input
                id={`${idPrefix}_amt`}
                type="number"
                min={0}
                step={1}
                className="mt-1"
                value={value.amount ?? ""}
                onChange={(e) => onChange({ recovery: "fixed", amount: Number(e.target.value) || null })}
              />
            </div>
          )}
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Pay the contractors from your office account, not the client account. No interest or fees are added. The landlord sees these
            terms when they approve, and nothing is paid up front until they do.
            {months != null && budget ? ` At this rate the budget is repaid in about ${months} month${months === 1 ? "" : "s"}.` : ""}
          </p>
          {months != null && months > 12 && (
            <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 sm:col-span-2">
              This would take over 12 months to repay. Interest-free credit repaid within 12 months in 12 or fewer payments is
              normally exempt from consumer credit rules; longer may not be. Keep it under 12 months or check with your compliance
              adviser first.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export interface FundInfo {
  rule: { mode: "percent" | "fixed"; value: number; target: number | null } | null;
  ruleText: string;
  balance: number;
  hasLandlord: boolean;
}

const STATUS: Record<string, { label: string; tone: "neutral" | "warning" | "success" | "danger" | "info" }> = {
  planning: { label: "Planning", tone: "neutral" },
  awaiting_landlord: { label: "Waiting for landlord", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  declined: { label: "Declined", tone: "danger" },
  done: { label: "Done", tone: "info" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

function ukDate(iso: string) {
  return new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function useRefurbApi(propertyId: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function call(body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/properties/${propertyId}/refurb`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Couldn't save. Please try again.");
        return null;
      }
      router.refresh();
      return data;
    } finally {
      setBusy(false);
    }
  }
  return { call, busy, error };
}

function moneyOrNull(v: string): number | null {
  const n = Number(v);
  return v.trim() === "" || !Number.isFinite(n) ? null : n;
}

/** The landlord's refurb fund for this home: their rent, set aside. */
export function RefurbFundCard({ propertyId, fund }: { propertyId: string; fund: FundInfo }) {
  const { call, busy, error } = useRefurbApi(propertyId);
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState<"in" | "out" | null>(null);
  const [mode, setMode] = useState<"off" | "percent" | "fixed">(fund.rule?.mode ?? "off");
  const [value, setValue] = useState(fund.rule ? String(fund.rule.value) : "");
  const [target, setTarget] = useState(fund.rule?.target != null ? String(fund.rule.target) : "");
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");

  if (!fund.hasLandlord) {
    return <p className="text-sm text-muted-foreground">Add a landlord to this home to set up a refurb fund.</p>;
  }

  return (
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Refurb fund</p>
          <p className="mt-0.5 text-2xl font-semibold tabular-nums">{formatMoney(fund.balance)}</p>
          <p className="text-sm text-muted-foreground">{fund.ruleText}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => { setEditing((v) => !v); setMoving(null); }}>
            {fund.rule ? "Change hold-back" : "Set up hold-back"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => { setMoving("in"); setEditing(false); }}>
            Move money in
          </Button>
          {fund.balance > 0 && (
            <Button size="sm" variant="ghost" onClick={() => { setMoving("out"); setEditing(false); }}>
              Release to landlord
            </Button>
          )}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        The landlord&apos;s own rent, kept in the client account for work on this home. It shows on their statements, and refurb projects set to
        &ldquo;pay from the fund&rdquo; use it first. Get the landlord&apos;s agreement before holding anything back.
      </p>

      {editing && (
        <div className="grid gap-3 rounded-lg bg-muted/40 p-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="rf_mode">Hold back</Label>
            <select
              id="rf_mode"
              className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={mode}
              onChange={(e) => setMode(e.target.value as typeof mode)}
            >
              <option value="off">Nothing</option>
              <option value="percent">A % of each rent payment</option>
              <option value="fixed">A fixed £ from each rent payment</option>
            </select>
          </div>
          {mode !== "off" && (
            <>
              <div>
                <Label htmlFor="rf_value">{mode === "percent" ? "Percent" : "Amount £"}</Label>
                <Input id="rf_value" type="number" min={0} step={mode === "percent" ? 1 : 0.01} className="mt-1" value={value} onChange={(e) => setValue(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="rf_target">Stop at £ (optional)</Label>
                <Input id="rf_target" type="number" min={0} step={1} className="mt-1" value={target} onChange={(e) => setTarget(e.target.value)} />
              </div>
            </>
          )}
          <div className="flex gap-2 sm:col-span-3">
            <Button
              size="sm"
              disabled={busy}
              onClick={async () => {
                const ok = await call({ action: "fund_rule", mode, value: Number(value) || 0, target: moneyOrNull(target) });
                if (ok) setEditing(false);
              }}
            >
              Save
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {moving && (
        <div className="grid gap-3 rounded-lg bg-muted/40 p-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="rf_amount">Amount £</Label>
            <Input id="rf_amount" type="number" min={0} step={0.01} className="mt-1" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="rf_memo">Note (optional)</Label>
            <Input
              id="rf_memo"
              className="mt-1"
              value={memo}
              placeholder={moving === "in" ? "e.g. Landlord agreed to set aside £500" : "e.g. Landlord asked for it back"}
              onChange={(e) => setMemo(e.target.value)}
            />
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-3">
            {moving === "in"
              ? "Comes out of what we owe the landlord, so only move money they've agreed to set aside."
              : "Goes back to what we owe the landlord and is paid with their next payout."}
          </p>
          <div className="flex gap-2 sm:col-span-3">
            <Button
              size="sm"
              disabled={busy || !(Number(amount) > 0)}
              onClick={async () => {
                const ok = await call({ action: "fund_move", direction: moving, amount: Number(amount), memo: memo || null });
                if (ok) {
                  setMoving(null);
                  setAmount("");
                  setMemo("");
                }
              }}
            >
              {moving === "in" ? "Move into fund" : "Release"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMoving(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

function ProjectCard({
  propertyId,
  p,
  fundBalance,
  rentPcm,
}: {
  propertyId: string;
  p: RefurbProjectItem;
  fundBalance: number;
  rentPcm: number;
}) {
  const { call, busy, error } = useRefurbApi(propertyId);
  const [addingJob, setAddingJob] = useState(false);
  const [jobSummary, setJobSummary] = useState("");
  const [editing, setEditing] = useState(false);
  const [scope, setScope] = useState(p.scope ?? "");
  const [budget, setBudget] = useState(p.budget != null ? String(p.budget) : "");
  const [target, setTarget] = useState(p.targetDate ?? "");
  const [upfront, setUpfront] = useState<Upfront | null>(p.upfront);
  const [recording, setRecording] = useState(false);
  const [note, setNote] = useState("");
  const status = STATUS[p.status] ?? { label: p.status, tone: "neutral" as const };
  const closed = p.status === "done" || p.status === "cancelled";
  const committed = p.quoted + p.spent;
  const over = p.budget != null && committed > p.budget;

  return (
    <li className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <p className="font-semibold">{p.title}</p>
          <p className="text-xs text-muted-foreground">
            {p.targetDate ? `Aim to finish by ${ukDate(p.targetDate)}` : "No finish date"}
            {p.payFromFund ? ` · Paid from the refurb fund first (${formatMoney(fundBalance)} in it)` : ""}
          </p>
          {p.upfront && <p className="text-xs text-muted-foreground">{upfrontText(p.upfront)}. No interest or fees.</p>}
        </div>
        <StatusBadge status={status.label} tone={status.tone} />
      </div>
      <div className="space-y-3 px-4 py-3 text-sm">
        {p.scope && !editing && <p className="whitespace-pre-wrap">{p.scope}</p>}

        <dl className="grid grid-cols-3 gap-2">
          <div>
            <dt className="text-xs text-muted-foreground">Budget</dt>
            <dd className="font-medium tabular-nums">{p.budget != null ? formatMoney(p.budget) : "Not set"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Quoted, not done</dt>
            <dd className="font-medium tabular-nums">{formatMoney(p.quoted)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Spent</dt>
            <dd className="font-medium tabular-nums">{formatMoney(p.spent)}</dd>
          </div>
        </dl>
        {p.advanced > 0 && (
          <p className="rounded-md border bg-muted/40 px-3 py-2">
            Agency paid up front {formatMoney(p.advanced)} · repaid {formatMoney(p.advanced - p.owed)} ·{" "}
            <span className="font-medium">still owed {formatMoney(p.owed)}</span>
            {p.owed > 0 && p.upfront
              ? (() => {
                  const m = repayMonths(p.owed, p.upfront, rentPcm);
                  return m ? ` (about ${m} month${m === 1 ? "" : "s"} more from this home's rent)` : "";
                })()
              : ""}
          </p>
        )}
        {over && (
          <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
            Quotes and spend ({formatMoney(committed)}) are over the budget. Agree a new budget with the landlord.
          </p>
        )}

        {p.decision && (
          <p className="text-xs text-muted-foreground">
            Landlord {p.decision.action} on {ukDate(p.decision.at)}
            {p.decision.via === "staff" ? ` (recorded by ${p.decision.by})` : " in their portal"}
            {p.decision.note ? `: "${p.decision.note}"` : ""}
          </p>
        )}
        {p.status === "awaiting_landlord" && p.sentAt && (
          <p className="text-xs text-muted-foreground">Sent to the landlord on {ukDate(p.sentAt)}.</p>
        )}

        {p.jobs.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {p.jobs.map((j) => (
              <li key={j.ticketId} className="flex items-center justify-between gap-2 px-3 py-2">
                <Link href={`/tickets/${j.ticketId}`} className="font-medium text-primary hover:underline">
                  {j.summary}
                </Link>
                <StatusBadge status={j.status} />
              </li>
            ))}
          </ul>
        )}

        {editing && (
          <div className="grid gap-3 rounded-lg bg-muted/40 p-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label htmlFor={`scope-${p.id}`}>What&apos;s being done</Label>
              <Textarea id={`scope-${p.id}`} rows={3} className="mt-1" value={scope} onChange={(e) => setScope(e.target.value)} />
            </div>
            <div>
              <Label htmlFor={`budget-${p.id}`}>Budget £</Label>
              <Input id={`budget-${p.id}`} type="number" min={0} step={1} className="mt-1" value={budget} onChange={(e) => setBudget(e.target.value)} />
            </div>
            <div>
              <Label htmlFor={`target-${p.id}`}>Finish by</Label>
              <Input id={`target-${p.id}`} type="date" className="mt-1" value={target} onChange={(e) => setTarget(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 sm:col-span-2">
              <input
                type="checkbox"
                defaultChecked={p.payFromFund}
                onChange={(e) => void call({ action: "update", project_id: p.id, pay_from_fund: e.target.checked })}
              />
              Pay jobs from the refurb fund first
            </label>
            <UpfrontFields value={upfront} onChange={setUpfront} budget={moneyOrNull(budget)} rentPcm={rentPcm} idPrefix={`up-${p.id}`} />
            {(p.status === "approved" || p.status === "awaiting_landlord") && (
              <p className="text-xs text-muted-foreground sm:col-span-2">
                Changing the scope, budget or up-front terms means asking the landlord again.
              </p>
            )}
            <div className="flex gap-2 sm:col-span-2">
              <Button
                size="sm"
                disabled={busy}
                onClick={async () => {
                  const ok = await call({
                    action: "update",
                    project_id: p.id,
                    scope: scope || null,
                    budget: moneyOrNull(budget),
                    target_date: target || null,
                    upfront,
                  });
                  if (ok) setEditing(false);
                }}
              >
                Save
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {addingJob && (
          <div className="flex flex-col gap-2 rounded-lg bg-muted/40 p-3 sm:flex-row">
            <Input
              aria-label="Job"
              placeholder="e.g. Replace kitchen worktops"
              value={jobSummary}
              onChange={(e) => setJobSummary(e.target.value)}
            />
            <Button
              size="sm"
              disabled={busy || !jobSummary.trim()}
              onClick={async () => {
                const ok = await call({ action: "add_job", project_id: p.id, summary: jobSummary.trim() });
                if (ok) {
                  setJobSummary("");
                  setAddingJob(false);
                }
              }}
            >
              Add job
            </Button>
          </div>
        )}

        {recording && (
          <div className="space-y-2 rounded-lg bg-muted/40 p-3">
            <Label htmlFor={`note-${p.id}`}>What did the landlord say? (optional)</Label>
            <Input id={`note-${p.id}`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Agreed by phone" />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={async () => { if (await call({ action: "record_decision", project_id: p.id, decision: "approved", note: note || null })) setRecording(false); }}>
                They approved
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={async () => { if (await call({ action: "record_decision", project_id: p.id, decision: "declined", note: note || null })) setRecording(false); }}>
                They declined
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setRecording(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {!closed && (
          <div className="flex flex-wrap gap-2 border-t pt-3">
            {(p.status === "planning" || p.status === "declined") && (
              <Button size="sm" disabled={busy} onClick={() => void call({ action: "send_to_landlord", project_id: p.id })}>
                Ask landlord to approve
              </Button>
            )}
            {p.status === "awaiting_landlord" && (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void call({ action: "send_to_landlord", project_id: p.id })}>
                Send again
              </Button>
            )}
            {p.status !== "approved" && (
              <Button size="sm" variant="ghost" onClick={() => setRecording(true)}>
                Record their answer
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => setAddingJob(true)}>
              + Add a job
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing((v) => !v)}>
              Edit
            </Button>
            {p.status === "approved" && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void call({ action: "update", project_id: p.id, status: "done" })}>
                Mark done
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() =>
                void call(p.jobs.length ? { action: "update", project_id: p.id, status: "cancelled" } : { action: "delete", project_id: p.id })
              }
            >
              {p.jobs.length ? "Cancel project" : "Delete"}
            </Button>
          </div>
        )}
        {p.status !== "approved" && !closed && p.jobs.length > 0 && (
          <p className="text-xs text-muted-foreground">Jobs can be quoted now. Wait for the landlord&apos;s yes before booking the work.</p>
        )}
        {error && <p className="text-sm text-red-700">{error}</p>}
      </div>
    </li>
  );
}

/** Refurb projects on the property's Repairs tab. */
export function RefurbProjectsPanel({
  propertyId,
  projects,
  fund,
  rentPcm = 0,
}: {
  propertyId: string;
  projects: RefurbProjectItem[];
  fund: FundInfo;
  /** This home's rent, for the rough repayment time. */
  rentPcm?: number;
}) {
  const { call, busy, error } = useRefurbApi(propertyId);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [scope, setScope] = useState("");
  const [budget, setBudget] = useState("");
  const [target, setTarget] = useState("");
  const [fromFund, setFromFund] = useState(fund.balance > 0 || Boolean(fund.rule));
  const [upfront, setUpfront] = useState<Upfront | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const open = projects.filter((p) => p.status !== "done" && p.status !== "cancelled");
  const closed = projects.filter((p) => p.status === "done" || p.status === "cancelled");

  return (
    <div className="space-y-4">
      <RefurbFundCard propertyId={propertyId} fund={fund} />

      {open.length > 0 ? (
        <ul className="space-y-3">
          {open.map((p) => (
            <ProjectCard key={p.id} propertyId={propertyId} p={p} fundBalance={fund.balance} rentPcm={rentPcm} />
          ))}
        </ul>
      ) : (
        !adding && (
          <p className="text-sm text-muted-foreground">
            No refurb planned. Use a project for bigger work, like a new kitchen between tenants: set the scope and budget, get the
            landlord&apos;s yes, then add each job.
          </p>
        )
      )}

      {adding ? (
        <div className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="rp_title">Project</Label>
            <Input id="rp_title" className="mt-1" placeholder="e.g. Kitchen and bathroom refresh" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="rp_scope">What&apos;s being done</Label>
            <Textarea id="rp_scope" rows={3} className="mt-1" value={scope} onChange={(e) => setScope(e.target.value)} placeholder="The landlord sees this when they approve it." />
          </div>
          <div>
            <Label htmlFor="rp_budget">Budget £</Label>
            <Input id="rp_budget" type="number" min={0} step={1} className="mt-1" value={budget} onChange={(e) => setBudget(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="rp_target">Finish by (optional)</Label>
            <Input id="rp_target" type="date" className="mt-1" value={target} onChange={(e) => setTarget(e.target.value)} />
          </div>
          {fund.hasLandlord && (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" checked={fromFund} onChange={(e) => setFromFund(e.target.checked)} />
              Pay jobs from the refurb fund first ({formatMoney(fund.balance)} in it now)
            </label>
          )}
          {fund.hasLandlord && (
            <UpfrontFields value={upfront} onChange={setUpfront} budget={moneyOrNull(budget)} rentPcm={rentPcm} idPrefix="rp_new" />
          )}
          {error && <p className="text-sm text-red-700 sm:col-span-2">{error}</p>}
          <div className="flex gap-2 sm:col-span-2">
            <Button
              size="sm"
              disabled={busy || !title.trim()}
              onClick={async () => {
                const ok = await call({
                  action: "create",
                  title: title.trim(),
                  scope: scope || null,
                  budget: moneyOrNull(budget),
                  target_date: target || null,
                  pay_from_fund: fund.hasLandlord && fromFund,
                  upfront: fund.hasLandlord ? upfront : null,
                });
                if (ok) {
                  setAdding(false);
                  setUpfront(null);
                  setTitle("");
                  setScope("");
                  setBudget("");
                  setTarget("");
                }
              }}
            >
              Start project
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
          + Plan a refurb
        </Button>
      )}

      {closed.length > 0 && (
        <div>
          <button type="button" className="text-sm text-muted-foreground hover:underline" onClick={() => setShowClosed((v) => !v)}>
            {showClosed ? "Hide" : "Show"} finished projects ({closed.length})
          </button>
          {showClosed && (
            <ul className="mt-3 space-y-3">
              {closed.map((p) => (
                <ProjectCard key={p.id} propertyId={propertyId} p={p} fundBalance={fund.balance} rentPcm={rentPcm} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
