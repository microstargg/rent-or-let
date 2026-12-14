"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/utils";
import { BANKS, findBank, looksLikeOtherBank } from "@/lib/bank-feed/banks";

export function StatementCsvImport({
  title,
  description,
  pdfAllowed = false,
  bankId,
  hideHelp = false,
}: {
  title?: string;
  description?: string;
  /** The agency's chosen bank: its own download steps and a wrong-bank check. */
  bankId?: string | null;
  /** The bank card above already shows the steps. */
  hideHelp?: boolean;
  /** PDFs are read with AI, so only when AI is on (it's off during the trial). */
  pdfAllowed?: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [check, setCheck] = useState<{
    confirmed: number;
    notTicked: number;
    mismatches: number;
    notInBank: number;
    unmatched: number;
  } | null>(null);

  async function onFile(file: File | null) {
    if (!file) return;
    setLoading(true);
    setMessage(null);
    setError(null);
    setWarning(null);
    setCheck(null);
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await fetch("/api/admin/bank-feed/import-csv", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Import failed");
      } else {
        const range = data.from && data.to ? ` (${data.from} to ${data.to})` : "";
        setMessage(
          [
            data.format ? `Read as ${data.format}.` : null,
            `${data.imported} new line(s)${range}, ${data.duplicates} already imported.`,
            `Money in: ${data.credits} line(s), ${formatMoney(Number(data.creditTotal ?? 0))}. ${data.matched} matched to tenants, ${data.exceptions} sent to Exceptions.`,
            `Money out: ${data.outgoingMatched} matched to payouts or jobs, ${data.outgoingUnmatched} not recognised.`,
            typeof data.closingBalance === "number" ? `Closing balance ${formatMoney(data.closingBalance)}.` : null,
          ]
            .filter(Boolean)
            .join(" ")
        );
        setCheck({
          confirmed: Number(data.confirmedTicks ?? 0),
          notTicked: Number(data.matched ?? 0),
          mismatches: Number(data.amountMismatches ?? 0),
          notInBank: Number(data.ticksNotInBank ?? 0),
          unmatched: Number(data.exceptions ?? 0),
        });
        const bank = findBank(bankId);
        if (bank && looksLikeOtherBank(bank, data.format)) {
          setWarning(
            `This looks like a ${data.format} file, but your client account is set to ${bank.name}. If that's the wrong account, nothing is lost: just check the lines below. If you've moved banks, change it on the bank card.`
          );
        }
        const read = Number(data.creditTotal ?? 0);
        const printed = data.statementMoneyIn;
        if (typeof printed === "number" && Math.abs(printed - read) > 0.01) {
          setWarning(
            `The statement says ${formatMoney(printed)} came in, but ${formatMoney(read)} was read. Check the imported lines below against the statement.`
          );
        }
        router.refresh();
      }
    } catch {
      setError("Import failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <h3 className="font-semibold">{title ?? "Import bank statement"}</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {description ??
          (pdfAllowed
            ? "Upload the file from your online banking: CSV, OFX, MT940, camt.053 or a PDF statement (PDFs are read automatically and can take up to a minute). Money in is matched to tenants by payment reference; money out is checked against landlord payouts and contractor jobs. Lines already imported are skipped, so you can export the last 7 days every morning."
            : "Upload the file from your online banking: CSV, OFX, MT940 or camt.053. Money in is matched to tenants by payment reference; money out is checked against landlord payouts and contractor jobs. Lines already imported are skipped, so you can export the last 7 days every morning. Reading PDF statements uses AI, which is switched off during the trial.")}
      </p>
      {!hideHelp && <BankExportHelp />}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          type="file"
          accept={`${pdfAllowed ? ".pdf,application/pdf," : ""}.csv,text/csv,.tsv,text/tab-separated-values,.txt,text/plain,.ofx,.qfx,.sta,.mt940,.940,.xml`}
          disabled={loading}
          onChange={(e) => {
            void onFile(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
          className="text-sm file:mr-2 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-primary-foreground"
        />
        {loading && (
          <Button type="button" size="sm" variant="outline" disabled>
            Reading statement…
          </Button>
        )}
      </div>
      {message && <p className="mt-2 text-sm text-muted-foreground">{message}</p>}
      {check && (
        <div className="mt-3 rounded-lg border bg-muted/30 p-3 text-sm">
          <p className="font-medium">Bank check</p>
          <ul className="mt-1 space-y-0.5">
            <li>
              <span className="tabular-nums font-medium text-emerald-700">{check.confirmed}</span> rent{check.confirmed === 1 ? "" : "s"} marked as received and confirmed by the bank
            </li>
            <li>
              <span className="tabular-nums font-medium">{check.notTicked}</span> in the bank but not marked yet: recorded now against the right rent
            </li>
            <li className={check.mismatches ? "text-amber-800" : undefined}>
              <span className="tabular-nums font-medium">{check.mismatches}</span> where the amount differs from what was marked
            </li>
            <li className={check.notInBank ? "text-amber-800" : undefined}>
              <span className="tabular-nums font-medium">{check.notInBank}</span> marked as received but not in the bank
            </li>
            <li className={check.unmatched ? "text-amber-800" : undefined}>
              <span className="tabular-nums font-medium">{check.unmatched}</span> money in we couldn&apos;t match to a tenant
            </li>
          </ul>
          {check.mismatches + check.notInBank + check.unmatched > 0 && (
            <a href="/finance/exceptions" className="mt-2 inline-block text-primary hover:underline">
              Sort these out on Exceptions
            </a>
          )}
        </div>
      )}
      {warning && <p className="mt-2 text-sm text-amber-700">{warning}</p>}
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}

function BankExportHelp() {
  return (
    <details className="mt-1 text-xs text-muted-foreground">
      <summary className="cursor-pointer text-primary">How to download transactions from your bank</summary>
      <ul className="mt-2 space-y-1">
        {BANKS.filter((b) => b.id !== "other").map((b) => (
          <li key={b.id}>
            <span className="font-medium text-foreground">{b.name}:</span> {b.steps.slice(1, -1).join(" ")} Choose {b.fileType}.
          </li>
        ))}
        <li>
          Any other bank: a CSV with a date, a description and either one amount or paid in / paid out columns works.
          Menu names change now and then; look for Export or Download near the transaction list.
        </li>
      </ul>
    </details>
  );
}
