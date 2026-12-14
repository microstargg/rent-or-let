"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/utils";

interface OpenInvoiceOption {
  id: string;
  label: string;
  remaining: number;
  tenancyId?: string | null;
}

/** Bank text minus dates and times, which change every month. */
export function suggestRuleText(description: string | null | undefined): string {
  return (description ?? "")
    .replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, " ")
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, " ")
    .replace(/\b(FPI|FPO|BAC|BGC|TFR|FP|SO|DD|CR|DR)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

export function UnmatchedExceptionActions({
  exceptionId,
  invoices,
  tenancies = [],
  suggestedInvoiceId,
  bankDescription,
}: {
  exceptionId: string;
  invoices: OpenInvoiceOption[];
  /** What the bank line said, offered as a matching rule for next time. */
  bankDescription?: string | null;
  /** Tenancies the money can be held for as credit (tenant paid ahead, nothing due yet). */
  tenancies?: { id: string; label: string }[];
  suggestedInvoiceId?: string | null;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const initial =
    (suggestedInvoiceId && invoices.some((i) => i.id === suggestedInvoiceId)
      ? suggestedInvoiceId
      : invoices[0]?.id) ?? "";
  const [invoiceId, setInvoiceId] = useState(initial);
  const [creditMode, setCreditMode] = useState(invoices.length === 0 && tenancies.length > 0);
  const [tenancyId, setTenancyId] = useState(tenancies[0]?.id ?? "");
  const suggestion = suggestRuleText(bankDescription);
  const [remember, setRemember] = useState(false);
  const [ruleText, setRuleText] = useState(suggestion);
  const [ruleError, setRuleError] = useState<string | null>(null);

  /** Save the rule after the money is placed. Returns false if it couldn't be saved. */
  async function saveRule(forTenancyId: string | null | undefined): Promise<boolean> {
    if (!remember || !forTenancyId || !ruleText.trim()) return true;
    const res = await fetch("/api/admin/finance/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_match_rule", ruleText, tenancyId: forTenancyId }),
    });
    if (res.ok) return true;
    const data = await res.json().catch(() => ({}));
    setRuleError(`Matched, but the rule wasn't saved: ${data.error ?? "something went wrong"}`);
    return false;
  }

  const rememberBox = suggestion ? (
    <div className="w-full max-w-xs space-y-1 text-left text-xs">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} disabled={loading} />
        Next time, match payments that say:
      </label>
      {remember && (
        <input
          className="h-8 w-full rounded-md border bg-background px-2 text-xs"
          value={ruleText}
          maxLength={80}
          onChange={(e) => setRuleText(e.target.value)}
          disabled={loading}
          aria-label="Text the bank line must contain"
        />
      )}
      {ruleError && <p className="text-red-600">{ruleError}</p>}
    </div>
  ) : null;
  const selected = useMemo(
    () => invoices.find((i) => i.id === invoiceId) ?? null,
    [invoices, invoiceId]
  );

  async function allocate() {
    if (!invoiceId) return;
    setLoading(true);
    try {
      await fetch("/api/admin/finance/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "allocate_unmatched",
          exceptionId,
          invoiceId,
        }),
      });
      await saveRule(selected?.tenancyId);
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  async function addCredit() {
    if (!tenancyId) return;
    setLoading(true);
    try {
      await fetch("/api/admin/finance/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "credit_unmatched", exceptionId, tenancyId }),
      });
      await saveRule(tenancyId);
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  async function ignore() {
    setLoading(true);
    try {
      await fetch("/api/admin/finance/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "ignore_unmatched", exceptionId }),
      });
      router.refresh();
    } finally {
      setLoading(false);
    }
  }

  if (creditMode) {
    return (
      <div className="flex flex-col items-stretch gap-2 sm:items-end">
        <select
          className="h-9 max-w-xs rounded-md border bg-background px-2 text-sm"
          value={tenancyId}
          onChange={(e) => setTenancyId(e.target.value)}
          disabled={loading}
        >
          {tenancies.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
        {rememberBox}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" size="sm" onClick={addCredit} disabled={loading || !tenancyId}>
            {loading ? "Saving…" : "Hold as tenant credit"}
          </Button>
          {invoices.length > 0 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setCreditMode(false)} disabled={loading}>
              Match to rent instead
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" onClick={ignore} disabled={loading}>
            Ignore
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-stretch gap-2 sm:items-end">
      {invoices.length > 0 ? (
        <>
          <select
            className="h-9 max-w-xs rounded-md border bg-background px-2 text-sm"
            value={invoiceId}
            onChange={(e) => setInvoiceId(e.target.value)}
            disabled={loading}
          >
            {invoices.map((inv) => (
              <option key={inv.id} value={inv.id}>
                {inv.label} · {formatMoney(inv.remaining)} due
              </option>
            ))}
          </select>
          {rememberBox}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" size="sm" onClick={allocate} disabled={loading || !selected}>
              {loading ? "Saving…" : "Allocate"}
            </Button>
            {tenancies.length > 0 && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setCreditMode(true)} disabled={loading}>
                Hold as credit
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" onClick={ignore} disabled={loading}>
              Ignore
            </Button>
          </div>
        </>
      ) : (
        <Button type="button" size="sm" variant="outline" onClick={ignore} disabled={loading}>
          {loading ? "Saving…" : "Ignore (no open invoices)"}
        </Button>
      )}
    </div>
  );
}
