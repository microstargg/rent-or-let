import Link from "next/link";
import { TICKET_STATUS_PUBLIC_LABEL, ticketStatusTone } from "@/lib/maintenance/job-stage";
import { requireLandlordSession } from "@/lib/auth/server";
import {
  listPropertiesForLandlord,
  getLandlordBalance,
  listTicketsForLandlord,
} from "@/lib/db/queries";
import { getLandlordCompliance } from "@/lib/compliance/landlord-view";
import { AdminEmptyState, AdminSection, AdminPageHeader, StatusBadge } from "@/components/admin/admin-page";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";
import { complianceLabel, formatMoney } from "@/lib/portal-format";
import { listQuotesAwaitingLandlord } from "@/lib/maintenance/landlord-decision";
import { QuoteDecision } from "@/components/portal/quote-decision";
import { getFundBalances, getOwedToAgency, listProjectsAwaitingLandlord } from "@/lib/refurb/projects";
import { describeUpfront } from "@/lib/refurb/fund-rules";

export default async function LandlordPortalHome() {
  const ctx = await requireLandlordSession();
  if (!ctx) return null;

  const { landlordId, branchId } = ctx.profile.profile;
  const [props, balance, tickets, compliance, quotes, refurbs] = await Promise.all([
    listPropertiesForLandlord(landlordId),
    getLandlordBalance(landlordId),
    listTicketsForLandlord(landlordId),
    getLandlordCompliance(landlordId, branchId),
    listQuotesAwaitingLandlord(landlordId),
    listProjectsAwaitingLandlord(landlordId).catch(() => []),
  ]);
  const [funds, owedToAgency] = await Promise.all([
    getFundBalances(props.map((p) => p.id)).catch(() => new Map<string, number>()),
    getOwedToAgency(landlordId).catch(() => 0),
  ]);

  const propIds = new Set(props.map((p) => p.id));
  const openTickets = tickets.filter(
    (t) => !["completed", "cancelled"].includes(t.ticket.status)
  );
  const complianceAlerts = compliance.all
    .filter((r) => r.status !== "valid")
    .sort((a, b) => (a.item?.expiresAt ?? "").localeCompare(b.item?.expiresAt ?? ""));

  const stats = [
    {
      label: "Balance due to you",
      value: formatMoney(balance),
      href: "/landlord-portal/statements",
      link: "View statements",
    },
    ...(owedToAgency > 0
      ? [
          {
            label: "Owed to us for work paid up front",
            value: formatMoney(owedToAgency),
            href: "/landlord-portal/statements",
            link: "Repaid from your rent, no interest",
          },
        ]
      : []),
    {
      label: "Properties",
      value: props.length,
      href: "#properties",
      link: "See below",
    },
    {
      label: quotes.length ? "Repairs to approve" : "Open maintenance",
      value: quotes.length || openTickets.length,
      href: "#maintenance",
      link: "See below",
    },
    {
      label: "Compliance needing attention",
      value: complianceAlerts.length,
      href: "/landlord-portal/compliance",
      link: "View compliance",
    },
  ];

  return (
    <div>
      <AdminPageHeader
        title={`Welcome, ${ctx.profile.landlord.firstName}`}
        description="Your properties, money and maintenance at a glance"
      />

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map(({ label, value, href, link }) => (
          <Card key={label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-bold">{value}</p>
              <Button asChild variant="link" className="mt-2 h-auto p-0">
                <Link href={href}>{link}</Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      {quotes.length > 0 && (
        <AdminSection
          title="Waiting for your approval"
          description="These repairs cost more than your approval limit. Approve them here or reply to our email."
        >
          <ul className="space-y-3">
            {quotes.map((q) => (
              <li key={q.workOrderId} className="rounded-xl border border-amber-300 bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium">{q.summary}</p>
                    <p className="text-sm text-muted-foreground">
                      {q.propertyAddress} · reported {formatDate(q.reportedAt)}
                    </p>
                  </div>
                  {q.estimate != null && (
                    <p className="text-lg font-semibold tabular-nums">{formatMoney(q.estimate)}</p>
                  )}
                </div>
                {q.description && <p className="mt-2 text-sm">{q.description}</p>}
                <p className="mt-2 text-sm text-muted-foreground">
                  {q.contractorName ? `Quote from ${q.contractorName}` : "Quote from our contractor"}
                  {q.scheduledFor ? ` · could start ${formatDate(q.scheduledFor)}` : ""}
                </p>
                {q.photos.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {q.photos.slice(0, 6).map((url) => (
                      <a key={url} href={url} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt="Repair photo" className="h-20 w-20 rounded-md border object-cover" />
                      </a>
                    ))}
                  </div>
                )}
                {q.files.length > 0 && (
                  <ul className="mt-2 text-sm">
                    {q.files.map((f) => (
                      <li key={f.url}>
                        <a href={f.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                          {f.filename ?? (f.kind === "invoice" ? "Quote or invoice" : "Document")}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-3">
                  <QuoteDecision workOrderId={q.workOrderId} />
                </div>
              </li>
            ))}
          </ul>
        </AdminSection>
      )}

      {refurbs.length > 0 && (
        <div id="refurbs" className="scroll-mt-20">
          <AdminSection
            title="Planned work to approve"
            description="Bigger jobs we'd like to do on your properties. Nothing is booked until you approve."
          >
            <ul className="space-y-3">
              {refurbs.map((r) => (
                <li key={r.id} className="rounded-xl border border-amber-300 bg-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{r.title}</p>
                      <p className="text-sm text-muted-foreground">
                        {r.address}
                        {r.targetDate ? ` · aim to finish by ${formatDate(r.targetDate)}` : ""}
                      </p>
                    </div>
                    {r.budget != null && <p className="text-lg font-semibold tabular-nums">{formatMoney(r.budget)}</p>}
                  </div>
                  {r.scope && <p className="mt-2 whitespace-pre-wrap text-sm">{r.scope}</p>}
                  {r.upfront && <p className="mt-2 text-sm font-medium">{describeUpfront(r.upfront)}</p>}
                  {r.payFromFund && (
                    <p className="mt-2 text-sm text-muted-foreground">
                      Paid from your refurb fund first ({formatMoney(r.fundBalance)} held now), then from your rent.
                    </p>
                  )}
                  <div className="mt-3">
                    <QuoteDecision projectId={r.id} />
                  </div>
                </li>
              ))}
            </ul>
          </AdminSection>
        </div>
      )}

      {complianceAlerts.length > 0 && (
        <AdminSection
          title="Compliance needing attention"
          description="Certificates and checks that are not on file, expired or expiring soon"
        >
          <ul className="divide-y rounded-xl border bg-card">
            {complianceAlerts.slice(0, 5).map(({ key, type, item, propertyId, propertyAddress, status }) => (
              <li key={`${propertyId}:${key}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{complianceLabel(type)}</p>
                  <p className="text-sm text-muted-foreground">
                    {propertyAddress}
                    {item?.expiresAt ? ` · expires ${formatDate(item.expiresAt)}` : item ? "" : " · not on file yet"}
                  </p>
                </div>
                <StatusBadge status={status} />
              </li>
            ))}
          </ul>
        </AdminSection>
      )}

      <div id="properties" className="scroll-mt-20">
        <AdminSection title="Properties">
          {props.length ? (
            <ul className="divide-y rounded-xl border bg-card">
              {props.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">{p.displayAddress}</p>
                    <p className="text-sm text-muted-foreground">
                      {formatMoney(p.pricePcm)} pcm · {p.bedrooms} bed {p.propertyType.replaceAll("_", " ")}
                      {funds.get(p.id) ? ` · Refurb fund ${formatMoney(funds.get(p.id)!)}` : ""}
                    </p>
                  </div>
                  <StatusBadge status={p.status} />
                </li>
              ))}
            </ul>
          ) : (
            <AdminEmptyState
              title="No properties linked yet"
              description="Your agent will link your properties to this account."
            />
          )}
        </AdminSection>
      </div>

      <div id="maintenance" className="scroll-mt-20">
        <AdminSection title="Open maintenance" description="Repairs reported on your properties">
          {openTickets.length ? (
            <ul className="divide-y rounded-xl border bg-card">
              {openTickets.slice(0, 10).map(({ ticket, propertyAddress }) => (
                <li key={ticket.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">{ticket.summary}</p>
                    <p className="text-sm text-muted-foreground">
                      {propertyAddress} · reported {formatDate(ticket.createdAt)}
                    </p>
                  </div>
                  <StatusBadge status={TICKET_STATUS_PUBLIC_LABEL[ticket.status] ?? ticket.status} tone={ticketStatusTone(ticket.status)} />
                </li>
              ))}
            </ul>
          ) : (
            <AdminEmptyState title="No open maintenance" description="Nothing needs fixing right now." />
          )}
        </AdminSection>
      </div>
    </div>
  );
}
