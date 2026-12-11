import { requireStaffArea } from "@/lib/auth/server";
import Link from "next/link";
import { getDefaultBranch } from "@/lib/db/queries";
import { loadAgencyReports } from "@/lib/reports/agency-reports";
import { AdminEmptyState, AdminPageHeader, AdminSection, StatPill } from "@/components/admin/admin-page";
import { formatDay, formatMoney } from "@/lib/utils";

export const metadata = { title: "Reports" };

function pct(n: number | null): string {
  return n == null ? "—" : `${Math.round(n * 100)}%`;
}

export default async function ReportsPage() {
  await requireStaffArea("finance");
  const branch = await getDefaultBranch();
  if (!branch) {
    return <AdminEmptyState title="No branch set up yet" />;
  }
  const r = await loadAgencyReports(branch.id);
  const maxMonth = Math.max(1, ...r.fees.months.map((m) => m.management + m.letting));
  const arrearsTotal = r.arrears.bands.reduce((s, b) => s + b.amount, 0);

  return (
    <div>
      <AdminPageHeader
        title="Reports"
        description="How the business is doing over the last 12 months. Fees include VAT where you charge it."
        actions={
          <Link href="/finance/exports" className="text-sm font-medium text-primary hover:underline">
            Download exports
          </Link>
        }
      />

      <div className="mt-6 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <StatPill label="Occupancy" value={pct(r.occupancy.rate)} hint={`${r.occupancy.let} of ${r.occupancy.managed} let today`} />
        <StatPill
          label="Average void"
          value={r.occupancy.averageVoidDays == null ? "—" : `${r.occupancy.averageVoidDays} days`}
          hint={r.occupancy.relets ? `Across ${r.occupancy.relets} re-lets` : "No re-lets in 12 months"}
        />
        <StatPill label="Fees, 12 months" value={formatMoney(r.fees.total)} />
        <StatPill
          label="Rent overdue"
          value={formatMoney(arrearsTotal)}
          tone={arrearsTotal > 0 ? "warning" : "success"}
          href="/finance/arrears"
        />
      </div>

      <AdminSection title="Fee income by month" description="Management and letting fees taken from rent.">
        <div className="overflow-x-auto rounded-xl border bg-card p-4">
          <ul className="space-y-1.5" aria-label="Fee income by month">
            {r.fees.months.map((m) => {
              const total = m.management + m.letting;
              return (
                <li key={m.key} className="grid grid-cols-[3.5rem_1fr_6rem] items-center gap-3 text-sm">
                  <span className="text-muted-foreground">{m.label}</span>
                  <span className="flex h-4 overflow-hidden rounded bg-muted" title={`Management ${formatMoney(m.management)}, letting ${formatMoney(m.letting)}`}>
                    <span className="h-full bg-primary" style={{ width: `${(m.management / maxMonth) * 100}%` }} />
                    <span className="h-full bg-primary/40" style={{ width: `${(m.letting / maxMonth) * 100}%` }} />
                  </span>
                  <span className="text-right tabular-nums">{formatMoney(total)}</span>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary" /> Management fees</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-primary/40" /> Letting fees</span>
          </p>
        </div>
      </AdminSection>

      <div className="grid gap-x-6 lg:grid-cols-2">
        <AdminSection title="Rent overdue by age" description="Counted from the oldest unpaid rent.">
          <table className="w-full overflow-hidden rounded-xl border bg-card text-sm">
            <tbody className="divide-y">
              {r.arrears.bands.map((b) => (
                <tr key={b.label}>
                  <td className="px-4 py-2.5">{b.label}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-muted-foreground">{b.count} {b.count === 1 ? "tenancy" : "tenancies"}</td>
                  <td className="px-4 py-2.5 text-right font-medium tabular-nums">{formatMoney(b.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminSection>

        <AdminSection title="Repairs" description="Reported in the last 12 months, not counting planned work.">
          <table className="w-full overflow-hidden rounded-xl border bg-card text-sm">
            <tbody className="divide-y">
              <tr><td className="px-4 py-2.5">Reported</td><td className="px-4 py-2.5 text-right tabular-nums">{r.repairs.reported}</td></tr>
              <tr><td className="px-4 py-2.5">Finished</td><td className="px-4 py-2.5 text-right tabular-nums">{r.repairs.finished}</td></tr>
              <tr><td className="px-4 py-2.5">Open now</td><td className="px-4 py-2.5 text-right tabular-nums">{r.repairs.open}</td></tr>
              <tr><td className="px-4 py-2.5">Emergencies</td><td className="px-4 py-2.5 text-right tabular-nums">{r.repairs.emergencies}</td></tr>
              <tr>
                <td className="px-4 py-2.5">Typical time to finish</td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {r.repairs.medianDays == null ? "—" : `${r.repairs.medianDays < 1 ? "under a day" : `${Math.round(r.repairs.medianDays)} days`}`}
                </td>
              </tr>
              <tr><td className="px-4 py-2.5">Fixed by tenants with the self-help tips</td><td className="px-4 py-2.5 text-right tabular-nums">{r.repairs.selfFixed}</td></tr>
              <tr><td className="px-4 py-2.5">Planned jobs created</td><td className="px-4 py-2.5 text-right tabular-nums">{r.repairs.planned}</td></tr>
            </tbody>
          </table>
        </AdminSection>

        <AdminSection title="Empty right now" description="Managed properties with no tenant today, longest first.">
          {r.occupancy.emptyNow.length ? (
            <ul className="divide-y rounded-xl border bg-card text-sm">
              {r.occupancy.emptyNow.slice(0, 8).map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <Link href={`/properties/${p.id}`} className="min-w-0 truncate text-primary hover:underline">
                    {p.address}
                  </Link>
                  <span className="shrink-0 text-muted-foreground">
                    {p.days != null && p.since ? `${p.days} days, since ${formatDay(p.since)}` : "Not let yet"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <AdminEmptyState title="Every managed property is let" />
          )}
        </AdminSection>

        <AdminSection title="Top landlords by fees" description="Last 12 months.">
          {r.fees.topLandlords.length ? (
            <ul className="divide-y rounded-xl border bg-card text-sm">
              {r.fees.topLandlords.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <Link href={`/landlords/${l.id}`} className="min-w-0 truncate text-primary hover:underline">
                    {l.name}
                  </Link>
                  <span className="shrink-0 tabular-nums">{formatMoney(l.total)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <AdminEmptyState title="No fees taken yet" />
          )}
        </AdminSection>
      </div>
    </div>
  );
}
