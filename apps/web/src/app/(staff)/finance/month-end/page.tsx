import { requireStaffArea } from "@/lib/auth/server";
import Link from "next/link";
import { getBranchWithSettings, getDefaultBranch } from "@/lib/db/queries";
import { getMonthEndOverview, monthPeriod, shiftMonth } from "@/lib/db/queries/month-end";
import { getClientAccountCheck } from "@/lib/db/queries/client-account";
import { ClientAccountCheckForm } from "@/components/admin/client-account-check-form";
import { FinanceSubnav } from "@/components/admin/finance-subnav";
import { StatementCsvImport } from "@/components/admin/statement-csv-import";
import { isAiConfigured } from "@/lib/ai/client";
import { OpenBankingConnect } from "@/components/admin/open-banking-connect";
import { ensureAgency } from "@/lib/db/agency-scope";
import { getEnableBankingSetupStatus } from "@/lib/bank-feed/enable-banking-credentials";
import { listEnableBankingConnections } from "@/lib/bank-feed/enable-banking-sync";
import { isOpenBankingEnabled } from "@/lib/bank-feed/enable-banking";
import { BankStatementInbox } from "@/components/admin/bank-statement-inbox";
import { BankAccountCard } from "@/components/admin/bank-account-card";
import { bankInboxAddress } from "@/lib/bank-feed/email-in";
import { LandlordPayoutButton } from "@/components/admin/landlord-payout-button";
import {
  OutgoingLineActions,
  ReopenOutgoingButton,
} from "@/components/admin/outgoing-line-actions";
import {
  AdminEmptyState,
  AdminPageHeader,
  AdminTable,
  StatPill,
  StatusBadge,
} from "@/components/admin/admin-page";
import { Button } from "@/components/ui/button";
import { displayPersonName } from "@/lib/person-name";
import { formatCurrency, formatDate } from "@/lib/utils";

function StepHeader({
  n,
  title,
  done,
  label,
  description,
}: {
  n: number;
  title: string;
  done: boolean;
  label: string;
  description: string;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="flex gap-3">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
            done ? "bg-green-600 text-white" : "bg-muted text-foreground"
          }`}
        >
          {done ? "✓" : n}
        </span>
        <div>
          <h2 className="font-semibold">{title}</h2>
          <p className={`mt-0.5 max-w-2xl text-sm text-muted-foreground ${done ? "hidden sm:block" : ""}`}>{description}</p>
        </div>
      </div>
      <StatusBadge status={label} tone={done ? "success" : "warning"} />
    </div>
  );
}

/** A month end step. Finished steps fold away to their heading; click to open them again. */
function Step({
  n,
  title,
  done,
  doneLabel = "Done",
  todoLabel = "To do",
  description,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  doneLabel?: string;
  todoLabel?: string;
  description: string;
  children: React.ReactNode;
}) {
  const header = (
    <StepHeader n={n} title={title} done={done} label={done ? doneLabel : todoLabel} description={description} />
  );
  if (done) {
    return (
      <details id={`step-${n}`} className="group mt-4 scroll-mt-4 rounded-xl border bg-card p-5 shadow-sm">
        <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          {header}
          <span className="mt-2 block text-xs text-primary group-open:hidden">Show details</span>
        </summary>
        <div className="mt-4">{children}</div>
      </details>
    );
  }
  return (
    <section id={`step-${n}`} className="mt-4 scroll-mt-4 rounded-xl border bg-card p-5 shadow-sm">
      {header}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** The six steps as a bar across the top, so you can see how far through month end you are. */
function StepProgress({ steps }: { steps: Array<{ n: number; title: string; done: boolean }> }) {
  const doneCount = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done);
  return (
    <nav aria-label="Month end progress" className="mt-6 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <p className="font-medium">
          {doneCount} of {steps.length} steps done
        </p>
        {next ? (
          <a href={`#step-${next.n}`} className="text-primary hover:underline">
            Next: {next.title}
          </a>
        ) : (
          <p className="text-emerald-700">Month end finished</p>
        )}
      </div>
      <ol className="mt-3 grid grid-cols-6 gap-1.5">
        {steps.map((s) => (
          <li key={s.n}>
            <a
              href={`#step-${s.n}`}
              title={`${s.n}. ${s.title}`}
              className={`block h-2 rounded-full ${s.done ? "bg-green-600" : s === next ? "bg-amber-400" : "bg-muted"}`}
            >
              <span className="sr-only">
                Step {s.n}: {s.title} ({s.done ? "done" : "to do"})
              </span>
            </a>
            <span className="mt-1 hidden text-[11px] leading-tight text-muted-foreground lg:block">{s.title}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function monthLabel(month: string) {
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01T00:00:00Z`)
  );
}

export default async function MonthEndPage({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string;
    bank?: string;
    accounts?: string;
    imported?: string;
    bank_error?: string;
  }>;
}) {
  await requireStaffArea("finance");
  const params = await searchParams;
  const period = monthPeriod(params.month);
  const branch = await getDefaultBranch();
  if (!branch) {
    return <AdminEmptyState title="No branch" description="Set up a branch first." />;
  }
  const agencySlug = await ensureAgency();
  // Load every section at once; the bank connection list is cheap, so fetch it
  // alongside and drop it if open banking is off.
  const [data, account, setupStatus, connections, fullBranch] = await Promise.all([
    getMonthEndOverview(branch.id, period),
    getClientAccountCheck(branch.id, period),
    getEnableBankingSetupStatus(agencySlug, branch.id),
    listEnableBankingConnections(branch.id),
    getBranchWithSettings(branch.id),
  ]);
  const openBankingEnabled = setupStatus.source != null;
  const branchSettings = fullBranch?.settings ?? {};
  const lastStatement = branchSettings.last_statement_import ?? null;
  const statementInbox = bankInboxAddress(agencySlug, branchSettings.bank_inbox_token);
  const inboxAvailable = Boolean(process.env.RESEND_INBOUND_DOMAIN?.trim());
  const bankConnections = openBankingEnabled
    ? connections
        .filter((c) => c.status !== "revoked")
        .map((c) => ({
          id: c.id,
          bank: ((c.meta as { bank?: string } | null)?.bank as string | undefined) ?? null,
          accountName: c.accountName,
          accountNumberMask: c.accountNumberMask,
          status: c.status,
          lastSyncedAt: c.lastSyncedAt?.toISOString() ?? null,
          consentExpiresAt: c.consentExpiresAt?.toISOString() ?? null,
        }))
    : [];
  const bankNotice =
    params.bank === "connected"
      ? `Bank connected: ${params.accounts ?? "1"} account(s), ${params.imported ?? "0"} transaction(s) pulled and matched.`
      : null;
  // Re-work the difference from the saved bank balance so later fixes to the records show up.
  const difference =
    account.saved != null ? Math.round((account.saved.bank_balance - account.expected) * 100) / 100 : null;
  const balanced = difference != null && Math.abs(difference) < 0.01;
  const sameAsLast =
    difference != null &&
    !balanced &&
    account.previous != null &&
    Math.abs(difference - account.previous.difference) < 0.01;

  // OFX / MT940 / camt files give a closing balance rather than one per line.
  const suggestedBalance =
    account.suggestedBalance ??
    (lastStatement?.to === period.to && lastStatement.closing_balance != null ? lastStatement.closing_balance : null);

  const today = new Date().toISOString().slice(0, 10);
  const coverTo = period.to < today ? period.to : today;
  const lastBookedIso = data.lastBooked?.toISOString().slice(0, 10) ?? null;
  const imported = Boolean(lastBookedIso && lastBookedIso >= coverTo);
  const unpaidRent = data.rent.filter((r) => r.outstanding > 0.005);

  const unmatchedPayouts = data.payouts.filter((p) => !p.bankTxnId);
  const unmatchedJobs = data.contractorPayments.filter((j) => !j.bankTxnId);
  const outgoingsChecked =
    data.payouts.length + data.contractorPayments.length > 0 &&
    unmatchedPayouts.length === 0 &&
    unmatchedJobs.length === 0 &&
    data.unexpected.length === 0;

  const stepsDone = [
    { n: 1, title: "Check rent has come in", done: imported && unpaidRent.length === 0 },
    { n: 2, title: "Clear payment exceptions", done: data.openExceptions === 0 },
    { n: 3, title: "Pay landlords", done: data.balances.length === 0 },
    { n: 4, title: "Check payments out", done: outgoingsChecked },
    { n: 5, title: "Send landlord statements", done: data.statementCount > 0 },
    { n: 6, title: "Check the client account balance", done: balanced || sameAsLast },
  ];

  return (
    <div>
      <AdminPageHeader
        title="Month end"
        description="Check rent has landed, pay landlords, then check the payments you sent match what's recorded."
        actions={
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm" className="min-h-10">
              <Link href={`/finance/month-end?month=${shiftMonth(period.month, -1)}`}>←</Link>
            </Button>
            <span className="min-w-[9rem] text-center font-medium">{monthLabel(period.month)}</span>
            <Button asChild variant="outline" size="sm" className="min-h-10">
              <Link href={`/finance/month-end?month=${shiftMonth(period.month, 1)}`}>→</Link>
            </Button>
          </div>
        }
      />
      <FinanceSubnav />

      <div className="mt-6 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <StatPill label="Rent expected" value={formatCurrency(data.rentExpected)} />
        <StatPill
          label="Rent received"
          value={formatCurrency(data.rentReceived)}
          tone={data.rentReceived + 0.005 >= data.rentExpected ? "success" : "warning"}
        />
        <StatPill
          label="Still to pay landlords"
          value={formatCurrency(data.balances.reduce((s, b) => s + b.balance, 0))}
          tone={data.balances.length ? "warning" : "success"}
        />
        <StatPill
          label="Job margin"
          value={formatCurrency(data.jobMargin)}
          hint="Client charges minus contractor costs"
        />
      </div>

      <StepProgress steps={stepsDone} />

      <Step
        n={1}
        title="Check rent has come in"
        done={imported && unpaidRent.length === 0}
        doneLabel="All received"
        todoLabel={imported ? `${unpaidRent.length} unpaid` : "Import statement"}
        description="Upload the bank statement. Rent is matched to tenants by payment reference, and anything unpaid is listed below."
      >
        <p className="mb-3 text-sm">
          {lastBookedIso
            ? `Bank lines imported up to ${formatDate(lastBookedIso)}${imported ? "." : ` — import up to ${formatDate(coverTo)} to cover this month.`}`
            : "No bank statement imported yet."}
          {lastStatement && (
            <span className="text-muted-foreground">
              {" "}Last file read as {lastStatement.format}
              {lastStatement.via === "email" ? " (emailed in)" : ""}.
            </span>
          )}
        </p>
        {openBankingEnabled ? (
          <div className="mb-3">
            <OpenBankingConnect
              connections={bankConnections}
              notice={bankNotice}
              noticeError={params.bank_error ?? null}
            />
          </div>
        ) : isOpenBankingEnabled() ? (
          <p className="mb-3 text-sm text-muted-foreground">
            Tired of downloading statements?{" "}
            <Link href="/settings/bank-feed" className="text-primary underline">
              Set up a live bank feed
            </Link>{" "}
            and pull transactions straight from your bank.
          </p>
        ) : null}
        {bankConnections.some((c) => c.status === "active") ? (
          <details className="rounded-xl border bg-card p-4 text-sm">
            <summary className="cursor-pointer font-medium text-primary">Upload a bank statement instead</summary>
            <div className="mt-3">
              <StatementCsvImport pdfAllowed={isAiConfigured()} title="Upload bank statement" />
            </div>
          </details>
        ) : (
          <BankAccountCard
            bankId={branchSettings.client_account_bank ?? null}
            accountName={branchSettings.client_account_name ?? null}
            sortCode={branchSettings.client_account_sort_code ?? null}
            accountNumber={branchSettings.client_account_number ?? null}
            statement={
              lastStatement
                ? {
                    closingBalance: lastStatement.closing_balance,
                    to: lastStatement.to,
                    format: lastStatement.format,
                    via: lastStatement.via,
                  }
                : null
            }
            toSortOut={data.openExceptions}
            pdfAllowed={isAiConfigured()}
            uploadTitle={openBankingEnabled ? "Or upload a bank statement" : "Upload the file"}
          />
        )}
        {inboxAvailable && (
          <div className="mt-3">
            <BankStatementInbox initialAddress={statementInbox} available={inboxAvailable} />
          </div>
        )}
        {unpaidRent.length > 0 && (
          <div className="mt-4">
            <AdminTable headers={["Property", "Renter", "Due", "Amount", "Outstanding"]}>
              {unpaidRent.map((r) => (
                <tr key={r.invoiceId}>
                  <td className="px-4 py-3 font-medium">{r.propertyAddress ?? "—"}</td>
                  <td className="px-4 py-3">
                    {r.renterFirstName ? displayPersonName(r.renterFirstName, r.renterLastName ?? "") : "—"}
                  </td>
                  <td className="px-4 py-3">{formatDate(r.dueDate)}</td>
                  <td className="px-4 py-3">{formatCurrency(r.amount)}</td>
                  <td className="px-4 py-3 font-semibold text-red-700">{formatCurrency(r.outstanding)}</td>
                </tr>
              ))}
            </AdminTable>
            <p className="mt-2 text-sm text-muted-foreground">
              Chase these from{" "}
              <Link href="/finance/arrears" className="text-primary underline">
                Arrears
              </Link>
              . Late payments go into next month&apos;s payout automatically.
            </p>
          </div>
        )}
      </Step>

      <Step
        n={2}
        title="Clear payment exceptions"
        done={data.openExceptions === 0}
        doneLabel="Clear"
        todoLabel={`${data.openExceptions} open`}
        description="Money that came in but couldn't be matched to a tenant. Sort these out before paying landlords so nobody is short."
      >
        {data.openExceptions > 0 ? (
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/finance/exceptions">Review {data.openExceptions} exception(s)</Link>
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing waiting.</p>
        )}
        {data.tenantCredit.count > 0 && (
          <p className="mt-3 text-sm text-muted-foreground">
            {formatCurrency(data.tenantCredit.total)} is held as credit for {data.tenantCredit.count} tenant
            {data.tenantCredit.count === 1 ? "" : "s"} (overpaid or paid ahead). It isn&apos;t the landlords&apos; until
            the rent it covers falls due.
            {data.tenantCredit.endedCount > 0 && (
              <span className="font-medium text-amber-700">
                {" "}
                {data.tenantCredit.endedCount} ended tenanc{data.tenantCredit.endedCount === 1 ? "y has" : "ies have"} credit to refund.
              </span>
            )}{" "}
            <Link href="/finance/arrears?tab=credit" className="text-primary underline">
              See who&apos;s in credit
            </Link>
          </p>
        )}
      </Step>

      <Step
        n={3}
        title="Pay landlords"
        done={data.balances.length === 0}
        doneLabel="All paid"
        todoLabel={`${data.balances.length} to pay`}
        description="Each balance is rent actually received, minus your fees and job charges at the client price. Pay from your bank, then mark it paid here."
      >
        {data.balances.length ? (
          <AdminTable headers={["Landlord", "Balance", ""]}>
            {data.balances.map((b) => (
              <tr key={b.landlordId}>
                <td className="px-4 py-3 font-medium">{b.name}</td>
                <td className="px-4 py-3">{formatCurrency(b.balance)}</td>
                <td className="px-4 py-3 text-right">
                  <LandlordPayoutButton landlordId={b.landlordId} />
                </td>
              </tr>
            ))}
          </AdminTable>
        ) : (
          <p className="text-sm text-muted-foreground">No landlord balances outstanding.</p>
        )}
      </Step>

      <Step
        n={4}
        title="Check payments out (optional)"
        done={outgoingsChecked}
        doneLabel="All checked"
        todoLabel={
          data.payouts.length + data.contractorPayments.length + data.unexpected.length
            ? `${unmatchedPayouts.length + unmatchedJobs.length + data.unexpected.length} to check`
            : "Nothing yet"
        }
        description="After paying, upload the statement again. Each payment out is matched to a landlord payout or contractor job; anything missing, a different amount or unexpected is listed here."
      >
        <StatementCsvImport pdfAllowed={isAiConfigured()}
          bankId={branchSettings.client_account_bank ?? null}
          title="Upload statement again"
          description="Export the same account again after you've paid. Lines from the first upload are skipped automatically."
        />

        <h3 className="mt-5 text-sm font-semibold">Landlord payouts this month</h3>
        {data.payouts.length ? (
          <AdminTable headers={["Landlord", "Recorded", "Amount", "In bank"]}>
            {data.payouts.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-3 font-medium">{displayPersonName(p.firstName, p.lastName)}</td>
                <td className="px-4 py-3">{formatDate(p.paidAt)}</td>
                <td className="px-4 py-3">{formatCurrency(p.amount)}</td>
                <td className="px-4 py-3">
                  {p.bankTxnId ? (
                    <StatusBadge status={`Seen ${formatDate(p.bankBookedAt!)}`} tone="success" />
                  ) : (
                    <StatusBadge status="Not found" tone="danger" />
                  )}
                </td>
              </tr>
            ))}
          </AdminTable>
        ) : (
          <p className="text-sm text-muted-foreground">No payouts recorded this month.</p>
        )}

        <h3 className="mt-5 text-sm font-semibold">Contractor payments for jobs this month</h3>
        {data.contractorPayments.length ? (
          <AdminTable headers={["Job", "Contractor cost", "Client charge", "In bank"]}>
            {data.contractorPayments.map((j) => (
              <tr key={j.id}>
                <td className="px-4 py-3">
                  <Link href={`/tickets/${j.ticketId}`} className="font-medium text-primary">
                    {j.contractorName}
                  </Link>
                  <p className="text-xs text-muted-foreground">{j.summary}</p>
                </td>
                <td className="px-4 py-3">{formatCurrency(j.cost)}</td>
                <td className="px-4 py-3">
                  {formatCurrency(j.charge)}
                  {j.charge !== j.cost && (
                    <span className="ml-1 text-xs text-muted-foreground">
                      (+{formatCurrency(j.charge - j.cost)})
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {j.bankTxnId ? (
                    <StatusBadge status={`Seen ${formatDate(j.bankBookedAt!)}`} tone="success" />
                  ) : (
                    <StatusBadge status="Not paid yet" tone="warning" />
                  )}
                </td>
              </tr>
            ))}
          </AdminTable>
        ) : (
          <p className="text-sm text-muted-foreground">No completed contractor jobs this month.</p>
        )}

        <h3 className="mt-5 text-sm font-semibold">Payments out we didn&apos;t expect</h3>
        {data.unexpected.length ? (
          <div className="space-y-3">
            {data.unexpected.map((t) => (
              <div key={t.id} className="rounded-lg border p-3">
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <span className="font-medium">{t.description || "Bank payment"}</span>
                  <span>
                    {formatDate(t.bookedAt)} ·{" "}
                    <span className="font-semibold text-red-700">{formatCurrency(Math.abs(t.amount))}</span>
                  </span>
                </div>
                <div className="mt-2">
                  <OutgoingLineActions transactionId={t.id} amount={t.amount} linkable={data.linkable} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">None.</p>
        )}

        {data.markedExpected.length > 0 && (
          <>
            <h3 className="mt-5 text-sm font-semibold">Marked as expected</h3>
            <AdminTable headers={["Payment", "Date", "Amount", "Note", ""]}>
              {data.markedExpected.map((t) => {
                const raw = (t.raw ?? {}) as { resolved_note?: string };
                return (
                  <tr key={t.id}>
                    <td className="px-4 py-3">{t.description || "Bank payment"}</td>
                    <td className="px-4 py-3">{formatDate(t.bookedAt)}</td>
                    <td className="px-4 py-3">{formatCurrency(Math.abs(t.amount))}</td>
                    <td className="px-4 py-3 text-muted-foreground">{raw.resolved_note ?? "—"}</td>
                    <td className="px-4 py-3 text-right">
                      <ReopenOutgoingButton transactionId={t.id} />
                    </td>
                  </tr>
                );
              })}
            </AdminTable>
          </>
        )}
      </Step>

      <Step
        n={5}
        title="Send landlord statements"
        done={data.statementCount > 0}
        doneLabel={`${data.statementCount} issued`}
        todoLabel="Not generated"
        description="Generate statements for the month from the ledger and send them to landlords."
      >
        <Button asChild variant="outline" className="min-h-11">
          <Link href="/finance/statements">
            {data.statementCount ? "View statements" : "Generate statements"}
          </Link>
        </Button>
      </Step>

      <Step
        n={6}
        title="Check the client account balance"
        done={balanced || sameAsLast}
        doneLabel={balanced ? "Balanced" : "Same as last month"}
        todoLabel={difference == null ? "Not checked" : `Out by ${formatCurrency(Math.abs(difference))}`}
        description="Enter the closing balance from your bank statement. It should equal what the records say you're holding. Deposits are held by the deposit schemes, so they're not included."
      >
        <ClientAccountCheckForm
          month={period.month}
          periodEndLabel={formatDate(period.to)}
          initialBalance={account.saved?.bank_balance ?? suggestedBalance}
        />
        {account.saved == null && suggestedBalance != null && (
          <p className="mt-2 text-xs text-muted-foreground">
            Filled in from your last statement upload. Check it matches the statement.
          </p>
        )}

        <div className="mt-4 overflow-hidden rounded-lg border">
          <table className="w-full text-sm">
            <tbody>
              {account.lines.map((l) => (
                <tr key={l.label} className="border-b last:border-0">
                  <td className="px-4 py-2">{l.label}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatCurrency(l.amount)}</td>
                </tr>
              ))}
              <tr className="border-t bg-muted/50 font-semibold">
                <td className="px-4 py-2">Should be in the bank</td>
                <td className="px-4 py-2 text-right tabular-nums">{formatCurrency(account.expected)}</td>
              </tr>
              {account.saved && (
                <>
                  <tr>
                    <td className="px-4 py-2">Actually in the bank</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {formatCurrency(account.saved.bank_balance)}
                    </td>
                  </tr>
                  <tr className="font-semibold">
                    <td className="px-4 py-2">Difference</td>
                    <td
                      className={`px-4 py-2 text-right tabular-nums ${balanced ? "text-green-700" : "text-red-700"}`}
                    >
                      {formatCurrency(difference ?? 0)}
                    </td>
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>

        {difference != null && !balanced && (
          <div className="mt-3 space-y-1 text-sm text-muted-foreground">
            {sameAsLast ? (
              <p>
                Same difference as last month, so nothing new has gone wrong. This is usually money
                from before you started using the system. Add a landlord adjustment or a note to clear it.
              </p>
            ) : (
              account.previous && (
                <p>
                  Last month the difference was {formatCurrency(account.previous.difference)}, so{" "}
                  {formatCurrency(difference - account.previous.difference)} of it is new this month.
                </p>
              )
            )}
            {account.unexplainedOut > 0 && (
              <p>
                {formatCurrency(account.unexplainedOut)} of payments out haven&apos;t been explained
                yet (step 4). Link or mark them, then check again.
              </p>
            )}
            {difference > 0 && <p>More in the bank than expected: often money in that hasn&apos;t been imported yet.</p>}
            {difference < 0 && <p>Less in the bank than expected: often a payment out not yet uploaded, or rent recorded by hand that never arrived.</p>}
          </div>
        )}
      </Step>
    </div>
  );
}
