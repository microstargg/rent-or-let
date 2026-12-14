"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export interface BankMatchRuleRow {
  id: string;
  text: string;
  label: string;
}

/**
 * Saved matching rules: bank money whose description contains the text goes to that
 * tenancy's rent automatically on the next upload (e.g. Universal Credit, a parent paying).
 */
export function BankMatchRules({
  rules,
  tenancies,
}: {
  rules: BankMatchRuleRow[];
  tenancies: { id: string; label: string }[];
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [tenancyId, setTenancyId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function post(body: Record<string, unknown>) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/finance/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Something went wrong");
        return false;
      }
      router.refresh();
      return true;
    } finally {
      setLoading(false);
    }
  }

  async function add() {
    if (!text.trim() || !tenancyId) return;
    if (await post({ action: "save_match_rule", ruleText: text, tenancyId })) {
      setText("");
      setTenancyId("");
    }
  }

  return (
    <div className="space-y-3">
      {rules.length > 0 ? (
        <ul className="divide-y rounded-xl border bg-card">
          {rules.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
              <span className="min-w-0">
                Says <span className="font-mono font-medium">&ldquo;{r.text}&rdquo;</span>
                <span className="text-muted-foreground"> → {r.label}</span>
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={loading}
                onClick={() => void post({ action: "delete_match_rule", ruleId: r.id })}
              >
                Delete
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          No rules yet. Tick &ldquo;Next time, match payments that say&rdquo; when you match money above, or add one here.
        </p>
      )}
      <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3">
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs font-medium">
          Bank line contains
          <input
            className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
            value={text}
            maxLength={80}
            placeholder="e.g. DWP UC 1234567"
            onChange={(e) => setText(e.target.value)}
            disabled={loading}
          />
        </label>
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs font-medium">
          Match to
          <select
            className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
            value={tenancyId}
            onChange={(e) => setTenancyId(e.target.value)}
            disabled={loading}
          >
            <option value="">Choose a tenancy…</option>
            {tenancies.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <Button type="button" size="sm" onClick={() => void add()} disabled={loading || !text.trim() || !tenancyId}>
          Save rule
        </Button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
