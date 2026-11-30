"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/utils";

interface Suggestion {
  kind: "quote" | "invoice" | "other";
  supplier: string | null;
  number: string | null;
  date: string | null;
  net: number | null;
  vat: number | null;
  total: number | null;
  description: string | null;
  warnings: string[];
}

export interface JobOption {
  id: string;
  label: string;
}

/**
 * On a quote or invoice attached to a repair: read the amounts with AI, then the
 * person chooses to use the total as the job's quote or the contractor's cost.
 */
export function ContractorDocReader({
  ticketId,
  documentId,
  jobs,
  initial,
}: {
  ticketId: string;
  documentId: string;
  /** Jobs on this repair that aren't finished. */
  jobs: JobOption[];
  initial?: Suggestion | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [read, setRead] = useState<Suggestion | null>(initial ?? null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [jobId, setJobId] = useState(jobs[0]?.id ?? "");

  async function readIt() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/admin/ai/read-document", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ document_id: documentId }),
    });
    const data = (await res.json().catch(() => ({}))) as { suggestion?: Suggestion; error?: string };
    setBusy(false);
    if (!res.ok || !data.suggestion) {
      setError(data.error ?? "Couldn't read that document.");
      return;
    }
    setRead(data.suggestion);
  }

  async function use(as: "quote" | "cost") {
    if (!read?.total || !jobId) return;
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/admin/tickets/${ticketId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        work_order: { action: "set_costs", id: jobId, ...(as === "quote" ? { cost_estimate: read.total } : { final_cost: read.total }) },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? "Couldn't update the job.");
      return;
    }
    setDone(
      as === "quote"
        ? `Quote set to ${formatMoney(read.total)}. If it's over the landlord's limit the job now waits for their approval.`
        : `Contractor cost set to ${formatMoney(read.total)}. It's charged when you complete the job.`
    );
    router.refresh();
  }

  if (!read) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={busy} onClick={readIt}>
          {busy ? "Reading…" : "Read amount"}
        </Button>
        {error && <span className="text-xs text-red-700">{error}</span>}
      </span>
    );
  }

  const amounts =
    read.total != null
      ? `${formatMoney(read.total)}${read.vat ? ` (${formatMoney(read.net ?? read.total - read.vat)} + ${formatMoney(read.vat)} VAT)` : ""}`
      : "No total found";

  return (
    <div className="mt-1 w-full rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
      <p className="font-medium">
        {read.kind === "quote" ? "Quote" : read.kind === "invoice" ? "Invoice" : "Document"}
        {read.number ? ` ${read.number}` : ""}
        {read.supplier ? ` from ${read.supplier}` : ""}: {amounts}
      </p>
      {read.description && <p className="mt-0.5">{read.description}</p>}
      <p className="mt-0.5 text-xs">Read by AI. Check it against the document before you use it.</p>
      {read.warnings.length > 0 && (
        <ul className="mt-1 text-xs font-medium text-amber-800">
          {read.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {done ? (
        <p className="mt-2 text-xs font-medium text-emerald-800">{done}</p>
      ) : read.total != null && jobs.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {jobs.length > 1 && (
            <select
              aria-label="Which job"
              className="h-8 rounded-md border bg-background px-2 text-xs"
              value={jobId}
              onChange={(e) => setJobId(e.target.value)}
            >
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.label}
                </option>
              ))}
            </select>
          )}
          <Button type="button" size="sm" variant={read.kind === "quote" ? "default" : "outline"} disabled={busy} onClick={() => use("quote")}>
            Use as the quote
          </Button>
          <Button type="button" size="sm" variant={read.kind === "invoice" ? "default" : "outline"} disabled={busy} onClick={() => use("cost")}>
            Use as contractor cost
          </Button>
        </div>
      ) : null}
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}
