import {
  listOpenInvoiceMatchCandidates,
  listPendingBankTransactions,
  updateBankTransaction,
  createUnmatchedException,
  insertBankTransaction,
} from "@/lib/db/queries/bank-feed";
import { recordPaymentAndAllocate, getPaymentByExternalRef } from "@/lib/db/queries/finance";
import { matchBankTransaction, matchByRules, type MatchRuleInput } from "@/lib/bank-feed/match";
import { getBankMatchRules } from "@/lib/branch-settings";
import { getBranchWithSettings } from "@/lib/db/queries/operations";
import { pairBankLinesWithTicks } from "@/lib/db/queries/bank-check";

function paymentExternalRef(providerTxnId: string): string {
  if (/^(csv|pdf|tl|eb)_/.test(providerTxnId)) return providerTxnId;
  return `csv_${providerTxnId}`;
}

export async function matchPendingBankTransactions(branchId: string): Promise<{
  matched: number;
  exceptions: number;
  skipped: number;
  /** Lines that confirmed rent staff had already ticked as received. */
  confirmedTicks: number;
  /** Lines from a tenant who had a tick, but for a different amount. */
  amountMismatches: number;
}> {
  // Rent ticked off by hand comes first, so a bank line doesn't pay it a second time.
  const { paired, mismatched, handled } = await pairBankLinesWithTicks(
    branchId,
    await listPendingBankTransactions(branchId)
  );
  const pending = (await listPendingBankTransactions(branchId)).filter((t) => !handled.has(t.id));
  let candidates = await listOpenInvoiceMatchCandidates(branchId);
  const branch = pending.length ? await getBranchWithSettings(branchId) : null;
  const rules: MatchRuleInput[] = branch
    ? getBankMatchRules(branch.settings).map((r) => ({ text: r.text, tenancyId: r.tenancy_id }))
    : [];
  let matched = 0;
  let exceptions = 0;
  const skipped = 0;

  for (const txn of pending) {
    const amount = Number(txn.amount);
    const input = {
      amount,
      description: txn.description,
      counterparty: txn.counterparty,
      bookedAt: txn.bookedAt,
    };
    let result = matchBankTransaction(input, candidates);
    // A unique payment reference still wins; otherwise the agency's own rules decide.
    if (result.confidence !== "high") {
      const byRule = matchByRules(input, rules, candidates);
      if (byRule) result = byRule;
    }

    if (result.confidence === "high" && result.invoiceId && result.tenancyId) {
      const externalRef = paymentExternalRef(txn.providerTxnId);
      const existing = await getPaymentByExternalRef(branchId, externalRef);
      if (existing) {
        await updateBankTransaction(txn.id, {
          matchStatus: "matched",
          paymentId: existing.id,
          invoiceId: result.invoiceId,
          tenancyId: result.tenancyId,
        });
        matched += 1;
        continue;
      }
      const posted = await recordPaymentAndAllocate({
        branchId,
        tenancyId: result.tenancyId,
        invoiceId: result.invoiceId,
        amount,
        method: "bank_transfer",
        externalRef,
        paidAt: txn.bookedAt,
        spillToTenancy: true,
      });
      if (posted?.payment) {
        await updateBankTransaction(txn.id, {
          matchStatus: "matched",
          paymentId: posted.payment.id,
          invoiceId: result.invoiceId,
          tenancyId: result.tenancyId,
        });
        // The payment may have cleared several invoices; reload what is still open.
        candidates = await listOpenInvoiceMatchCandidates(branchId);
        matched += 1;
        continue;
      }
    }

    const noteParts = [
      txn.description || "Bank credit",
      txn.counterparty ? `from ${txn.counterparty}` : null,
      result.reason !== "Ambiguous" ? result.reason : null,
    ].filter(Boolean);

    const exception = await createUnmatchedException({
      branchId,
      bankTransactionId: txn.id,
      amount,
      note: noteParts.join(" · "),
      suggestedInvoiceId: result.invoiceId,
      suggestedTenancyId: result.tenancyId,
    });
    await updateBankTransaction(txn.id, {
      matchStatus: "exception",
      exceptionId: exception.id,
      invoiceId: result.invoiceId,
      tenancyId: result.tenancyId,
    });
    exceptions += 1;
  }

  return { matched, exceptions, skipped, confirmedTicks: paired, amountMismatches: mismatched };
}

/** Insert a synthetic credit then run matching. */
export async function ingestAndMatchBankCredit(data: {
  branchId: string;
  connectionId: string;
  providerTxnId: string;
  amount: number;
  bookedAt?: Date;
  description?: string | null;
  counterparty?: string | null;
}) {
  const { row, created } = await insertBankTransaction({
    branchId: data.branchId,
    connectionId: data.connectionId,
    providerTxnId: data.providerTxnId,
    bookedAt: data.bookedAt ?? new Date(),
    amount: data.amount,
    description: data.description ?? null,
    counterparty: data.counterparty ?? null,
  });
  if (!created) return { transaction: row, alreadyExisted: true as const };
  const matchResult = await matchPendingBankTransactions(data.branchId);
  const { getBankTransactionById } = await import("@/lib/db/queries/bank-feed");
  const refreshed = await getBankTransactionById(row.id);
  return { transaction: refreshed ?? row, alreadyExisted: false as const, matchResult };
}
