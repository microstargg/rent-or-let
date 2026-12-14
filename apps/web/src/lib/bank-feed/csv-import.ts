import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { agencyEq, currentAgencyId } from "@/lib/db/agency-scope";
import { bankConnections } from "@/lib/db/schema";
import { ensureBankFeed, insertBankTransaction } from "@/lib/db/queries/bank-feed";
import { matchPendingBankTransactions } from "@/lib/bank-feed/sync";
import { matchOutgoingBankTransactions } from "@/lib/bank-feed/match-outgoing";
import { csvProviderTxnId, pdfProviderTxnId } from "@/lib/payment-ref";
import { listTicksNotInBank } from "@/lib/db/queries/bank-check";
import { parseStatementCsv, parseStatementFile, type CsvStatementRow } from "@/lib/bank-feed/statement-parse";
import { getBranchWithSettings, updateBranchSettings } from "@/lib/db/queries/operations";

export async function ensureCsvBankConnection(branchId: string) {
  await ensureBankFeed();
  const [existing] = await db
    .select()
    .from(bankConnections)
    .where(
      and(
        agencyEq(bankConnections.agencyId),
        eq(bankConnections.branchId, branchId),
        eq(bankConnections.provider, "csv")
      )
    )
    .limit(1);
  if (existing) {
    if (existing.status !== "active") {
      const [updated] = await db
        .update(bankConnections)
        .set({ status: "active", updatedAt: new Date() })
        .where(and(eq(bankConnections.id, existing.id), agencyEq(bankConnections.agencyId)))
        .returning();
      return updated ?? existing;
    }
    return existing;
  }

  const [created] = await db
    .insert(bankConnections)
    .values({
      agencyId: currentAgencyId(),
      branchId,
      provider: "csv",
      status: "active",
      accountName: "CSV statement import",
      meta: { source: "csv_import" },
    })
    .returning();
  return created;
}

export { parseStatementCsv, parseStatementFile } from "@/lib/bank-feed/statement-parse";
export type { CsvStatementRow, ParsedStatement } from "@/lib/bank-feed/statement-parse";

export interface StatementImportResult {
  credits: number;
  creditTotal: number;
  debits: number;
  imported: number;
  duplicates: number;
  matched: number;
  exceptions: number;
  /** Money in that confirmed rent already ticked as received. */
  confirmedTicks: number;
  /** Money in from a tenant whose tick was for a different amount. */
  amountMismatches: number;
  /** Ticks the uploaded statements should show but don't. */
  ticksNotInBank: number;
  outgoingMatched: number;
  outgoingUnmatched: number;
  from: string | null;
  to: string | null;
}

export interface StatementFileImportResult extends StatementImportResult {
  /** What the file was read as, e.g. "NatWest / RBS Bankline CSV". */
  format: string;
  closingBalance: number | null;
}

/**
 * Read any supported statement file (CSV, OFX, MT940, camt.053, Santander text),
 * import it and remember it as the latest statement for the Month end summary.
 */
export async function importStatementFileForBranch(
  branchId: string,
  text: string,
  filename: string,
  via: "upload" | "email" = "upload"
): Promise<StatementFileImportResult> {
  const parsed = parseStatementFile(text, filename);
  if (parsed.rows.length === 0) {
    throw new Error(`We read the file as ${parsed.format} but found no transactions in it.`);
  }
  const result = await importStatementRowsForBranch(branchId, parsed.rows);
  await rememberStatement(branchId, {
    format: parsed.format,
    to: result.to,
    closingBalance: parsed.closingBalance,
    via,
  });
  return { ...result, format: parsed.format, closingBalance: parsed.closingBalance };
}

/** Keep the newest statement seen (an older file uploaded later doesn't replace it). */
export async function rememberStatement(
  branchId: string,
  s: { format: string; to: string | null; closingBalance: number | null; via: "upload" | "email" }
) {
  const branch = await getBranchWithSettings(branchId);
  const prev = branch?.settings.last_statement_import;
  if (prev?.to && s.to && prev.to > s.to) return;
  await updateBranchSettings(branchId, {
    last_statement_import: {
      format: s.format,
      to: s.to,
      closing_balance: s.closingBalance,
      imported_at: new Date().toISOString(),
      via: s.via,
    },
  });
}

export async function importStatementCsvForBranch(
  branchId: string,
  csvText: string
): Promise<StatementImportResult> {
  return importStatementRowsForBranch(branchId, parseStatementCsv(csvText));
}

/**
 * Store bank lines (from a CSV or a PDF statement), match money in to open rent and
 * money out to landlord payouts and contractor jobs.
 */
export async function importStatementRowsForBranch(
  branchId: string,
  rows: CsvStatementRow[],
  opts: { source?: "csv" | "pdf" } = {}
): Promise<StatementImportResult> {
  const connection = await ensureCsvBankConnection(branchId);

  let imported = 0;
  let duplicates = 0;

  // Two identical lines on one day (e.g. two rent payments) are separate receipts;
  // number repeats so re-importing an overlapping statement still skips both.
  const seen = new Map<string, number>();
  for (const row of rows) {
    // A PDF is read by the AI model, whose wording of a description can vary between
    // reads, so PDF lines are keyed on date + amount only to keep re-imports idempotent.
    const key =
      opts.source === "pdf"
        ? pdfProviderTxnId(row.date, row.amount)
        : csvProviderTxnId(row.date, row.amount, row.description);
    const occurrence = seen.get(key) ?? 0;
    seen.set(key, occurrence + 1);
    const providerTxnId = occurrence === 0 ? key : `${key}_${occurrence + 1}`;
    const bookedAt = new Date(`${row.date}T12:00:00.000Z`);
    const { created } = await insertBankTransaction({
      branchId,
      connectionId: connection.id,
      providerTxnId,
      bookedAt,
      amount: row.amount,
      description: row.description,
      raw: row.balance != null ? { balance: row.balance } : {},
    });
    if (created) imported += 1;
    else duplicates += 1;
  }

  // Always run: payouts recorded since the last upload can now match lines already imported.
  const matchResult = await matchPendingBankTransactions(branchId);
  const outgoing = await matchOutgoingBankTransactions(branchId);

  const credits = rows.filter((r) => r.amount > 0);
  const dates = rows.map((r) => r.date).sort();
  return {
    credits: credits.length,
    creditTotal: Math.round(credits.reduce((sum, r) => sum + r.amount, 0) * 100) / 100,
    debits: rows.length - credits.length,
    imported,
    duplicates,
    matched: matchResult.matched,
    exceptions: matchResult.exceptions,
    confirmedTicks: matchResult.confirmedTicks,
    amountMismatches: matchResult.amountMismatches,
    ticksNotInBank: (await listTicksNotInBank(branchId)).rows.length,
    outgoingMatched: outgoing.matched,
    outgoingUnmatched: outgoing.unmatched,
    from: dates[0] ?? null,
    to: dates[dates.length - 1] ?? null,
  };
}
