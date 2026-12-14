"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BANKS, findBank } from "@/lib/bank-feed/banks";
import { formatMoney } from "@/lib/utils";
import { StatementCsvImport } from "@/components/admin/statement-csv-import";

export interface BankAccountCardProps {
  bankId: string | null;
  accountName: string | null;
  sortCode: string | null;
  accountNumber: string | null;
  /** From the last statement file read. */
  statement: { closingBalance: number | null; to: string | null; format: string; via: "upload" | "email" } | null;
  /** Bank money waiting on Exceptions. */
  toSortOut: number;
  pdfAllowed: boolean;
  uploadTitle?: string;
}

function dayLabel(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/**
 * The client account, Street-style: which bank, its details, the last statement's
 * balance, what's left to sort out, and that bank's own download steps above the upload.
 */
export function BankAccountCard(props: BankAccountCardProps) {
  const router = useRouter();
  const bank = findBank(props.bankId);
  const [editing, setEditing] = useState(!bank);
  const [choice, setChoice] = useState(props.bankId ?? "");
  const [name, setName] = useState(props.accountName ?? "");
  const [sortCode, setSortCode] = useState(props.sortCode ?? "");
  const [accountNumber, setAccountNumber] = useState(props.accountNumber ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!choice) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/bank-feed/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bank: choice, name, sortCode, accountNumber }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Not saved");
        return;
      }
      setEditing(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  if (editing || !bank) {
    const picked = findBank(choice);
    return (
      <div className="rounded-xl border bg-card p-4 shadow-sm">
        <h3 className="font-semibold">Which bank is your client account with?</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          We&apos;ll show you exactly where that bank keeps its download, and check each file looks like it came
          from there.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {BANKS.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setChoice(b.id)}
              className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition ${
                choice === b.id ? "border-primary ring-2 ring-primary/30" : "hover:bg-muted/50"
              }`}
            >
              <span className="h-4 w-4 shrink-0 rounded-sm" style={{ background: b.colour }} aria-hidden />
              <span>{b.name}</span>
            </button>
          ))}
        </div>
        {picked?.note && <p className="mt-2 text-sm text-amber-800">{picked.note}</p>}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="ba_name">Account name</Label>
            <Input id="ba_name" className="mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. PMS Client Account" />
          </div>
          <div>
            <Label htmlFor="ba_sort">Sort code</Label>
            <Input id="ba_sort" className="mt-1" value={sortCode} onChange={(e) => setSortCode(e.target.value)} placeholder="00-00-00" />
          </div>
          <div>
            <Label htmlFor="ba_num">Account number</Label>
            <Input id="ba_num" className="mt-1" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="12345678" />
          </div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          These are the same details tenants see for their standing orders.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => void save()} disabled={!choice || saving}>
            {saving ? "Saving…" : "Save bank"}
          </Button>
          {bank && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={saving}>
              Cancel
            </Button>
          )}
        </div>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </div>
    );
  }

  const s = props.statement;
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Client account</h3>
        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(true)}>
          Change bank
        </Button>
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,18rem)_1fr]">
        <div
          className="flex min-h-36 flex-col justify-between rounded-xl p-4 text-white shadow-sm"
          style={{ background: `linear-gradient(135deg, ${bank.colour}, ${bank.colour}cc)` }}
        >
          <p className="text-right text-sm font-semibold">{bank.name}</p>
          <div className="flex gap-6 text-xs">
            <div>
              <p className="opacity-80">Account no.</p>
              <p className="font-mono text-sm">{props.accountNumber || "—"}</p>
            </div>
            <div>
              <p className="opacity-80">Sort code</p>
              <p className="font-mono text-sm">{props.sortCode || "—"}</p>
            </div>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border p-3">
            <p className="text-sm text-muted-foreground">Statement balance</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">
              {s?.closingBalance != null ? formatMoney(s.closingBalance) : "—"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {s?.to
                ? `Up to ${dayLabel(s.to)}${s.via === "email" ? ", emailed in" : ""}`
                : "Upload a statement to see it"}
            </p>
          </div>
          <div className="rounded-xl border p-3">
            <p className="text-sm text-muted-foreground">Money to sort out</p>
            <p className={`mt-1 text-xl font-semibold tabular-nums ${props.toSortOut ? "text-amber-700" : ""}`}>
              {props.toSortOut}
            </p>
            {props.toSortOut > 0 ? (
              <Link href="/finance/exceptions" className="mt-1 inline-block text-xs text-primary hover:underline">
                Reconcile {props.toSortOut} transaction{props.toSortOut === 1 ? "" : "s"}
              </Link>
            ) : (
              <p className="mt-1 text-xs text-muted-foreground">Everything imported is matched</p>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-xl border bg-muted/20 p-3">
        <p className="text-sm font-medium">Get the file from {bank.name}</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-sm text-muted-foreground">
          {bank.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p className="mt-1 text-xs text-muted-foreground">
          File type to choose: <span className="font-medium text-foreground">{bank.fileType}</span>. Menu names can
          change; look for Export or Download near the transaction list.
        </p>
      </div>

      <div className="mt-3">
        <StatementCsvImport
          pdfAllowed={props.pdfAllowed}
          bankId={bank.id}
          hideHelp
          title={props.uploadTitle ?? "Upload the file"}
          description={
            props.pdfAllowed
              ? "CSV, OFX, MT940, camt.053 or a PDF statement. Money in is matched to tenants by payment reference; money out is checked against landlord payouts and contractor jobs."
              : "CSV, OFX, MT940 or camt.053. Money in is matched to tenants by payment reference; money out is checked against landlord payouts and contractor jobs."
          }
        />
      </div>
    </div>
  );
}
