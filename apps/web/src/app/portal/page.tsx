import { rentPeriodLabel } from "@/lib/finance/rent-schedule";
import Link from "next/link";
import {
  getActiveTenancyForRenter,
  listInvoicesForRenter,
  listTicketsForRenter,
} from "@/lib/db/queries";
import { requireRenterSession } from "@/lib/auth/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AdminPageHeader } from "@/components/admin/admin-page";
import { formatMoney } from "@/lib/portal-format";
import { AdminEmptyState, AdminSection } from "@/components/admin/admin-page";
import { listTenantDocuments } from "@/lib/portal/tenant-documents";
import { FileText } from "lucide-react";
import { listInspectionsForRenter } from "@/lib/db/queries/inspection-signoff";
import { signoffStatus } from "@/lib/inspections/signoff";

export default async function PortalDashboardPage() {
  const ctx = await requireRenterSession();
  if (!ctx) return null;

  const { branchId, renterId } = ctx.profile.profile;
  const [tenancy, invoices, tickets] = await Promise.all([
    getActiveTenancyForRenter(renterId, branchId),
    listInvoicesForRenter(branchId, renterId),
    listTicketsForRenter(branchId, renterId),
  ]);

  const documents = tenancy ? await listTenantDocuments(tenancy) : [];
  const toCheck = (await listInspectionsForRenter(renterId)).filter((r) => {
    const st = signoffStatus(r.signoff);
    return st.kind === "awaiting" && !r.signoff.signatures.some((s) => s.renterId === renterId);
  });
  const dueInvoices = invoices.filter((r) => r.invoice.status === "due");
  const openTickets = tickets.filter(
    (t) => !["completed", "cancelled"].includes(t.ticket.status)
  );

  return (
    <div>
      <AdminPageHeader
        title={`Welcome, ${ctx.profile.renter.firstName}`}
        description={
          tenancy
            ? `Active tenancy · ${formatMoney(tenancy.rentAmount)} ${rentPeriodLabel(tenancy.rentFrequency)}`
            : "No active tenancy"
        }
      />

      {toCheck.map(({ inspection, signoff }) => {
        const st = signoffStatus(signoff);
        return (
          <Link
            key={inspection.id}
            href={`/portal/inspections/${inspection.id}`}
            className="mt-6 block rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900"
          >
            <p className="font-semibold">Please check your {inspection.type === "move_out" ? "check-out" : inspection.type === "move_in" ? "check-in" : "inspection"} report</p>
            <p className="text-sm">
              Sign it or add comments{st.kind === "awaiting" ? ` within ${st.daysLeft} day${st.daysLeft === 1 ? "" : "s"}` : ""}. Tap to open.
            </p>
          </Link>
        );
      })}

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Due invoices</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{dueInvoices.length}</p>
            <Button asChild variant="link" className="mt-2 h-auto p-0">
              <Link href="/portal/rent">View rent</Link>
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Open repairs</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{openTickets.length}</p>
            <Button asChild variant="link" className="mt-2 h-auto p-0">
              <Link href="/portal/tickets">View maintenance</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      {tenancy && (
        <AdminSection
          title="Your documents"
          description="Your agreement and the safety certificates for your home. Download a copy any time."
        >
          {documents.length ? (
            <ul className="divide-y rounded-xl border bg-card">
              {documents.map((d) => (
                <li key={d.key}>
                  <a
                    href={d.href}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-3 px-4 py-3 hover:bg-muted/40"
                  >
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{d.title}</span>
                      {d.detail && <span className="block text-sm text-muted-foreground">{d.detail}</span>}
                    </span>
                    <span className="text-sm text-primary">Open</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <AdminEmptyState
              title="No documents yet"
              description="Your agent will add your agreement and certificates here."
            />
          )}
        </AdminSection>
      )}
    </div>
  );
}
