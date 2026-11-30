import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getTicketById,
  listTicketMessages,
  listWorkOrders,
  listContractors,
  getDefaultBranch,
  listDocumentsForEntity,
} from "@/lib/db/queries";
import { TicketStatusSelect } from "@/components/admin/ticket-status-select";
import { TicketMessageForm } from "@/components/admin/ticket-message-form";
import { WorkOrderPanel } from "@/components/admin/work-order-panel";
import { assignmentWarning } from "@/lib/maintenance/contractor-checks";
import { listAssignableStaff } from "@/lib/db/queries/notifications";
import { StatusBadge } from "@/components/admin/admin-page";
import { Button } from "@/components/ui/button";
import { HazardClock } from "@/components/admin/hazard-clock";
import { hazardForTicket, hazardSchedule, parseHazard } from "@/lib/tickets/hazard";
import { formatDateTime, humanize } from "@/lib/utils";
import { displayPersonName } from "@/lib/person-name";
import { listEmailsForTicket } from "@/lib/db/queries/email";

const SENDER_LABEL: Record<string, string> = {
  renter: "From tenant",
  tenant: "From tenant",
  contractor: "From contractor",
  landlord: "From landlord",
  staff: "Staff",
};

export default async function AdminTicketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const branch = await getDefaultBranch();
  const ticketRow = await getTicketById(id);
  if (!ticketRow) notFound();

  const [messages, workOrders, contractors, photos, staff, emails] = await Promise.all([
    listTicketMessages(id),
    listWorkOrders({ ticketId: id }),
    branch ? listContractors(branch.id) : [],
    listDocumentsForEntity("ticket", id),
    listAssignableStaff(),
    listEmailsForTicket(id, 30).catch(() => []),
  ]);

  const { ticket, propertyAddress, renterFirstName, renterLastName, renterPhone, renterEmail, renterId } = ticketRow;
  const tenantName = renterFirstName || renterLastName ? displayPersonName(renterFirstName ?? "", renterLastName ?? "") : null;
  const hazard = hazardForTicket(ticket);
  const closed = ticket.status === "completed" || ticket.status === "cancelled";
  const imageDocs = photos.filter(
    (d) => d.kind === "photo" || /\.(jpe?g|png|gif|webp)$/i.test(d.filename ?? d.url)
  );
  const otherDocs = photos.filter((d) => !imageDocs.includes(d));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="ghost" size="sm" className="min-h-11 px-2">
          <Link href="/tickets">← Tickets</Link>
        </Button>
        <Button asChild variant="outline" size="sm" className="min-h-11">
          <Link href="/jobs/board">Jobs board</Link>
        </Button>
      </div>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{ticket.summary}</h1>
          <p className="mt-1 text-muted-foreground">
            <Link href={`/properties/${ticket.propertyId}?tab=repairs`} className="hover:underline">
              {propertyAddress}
            </Link>
            {ticket.tenancyId && (
              <>
                {" · "}
                <Link href={`/tenancies/${ticket.tenancyId}`} className="hover:underline">
                  Tenancy
                </Link>
              </>
            )}
          </p>
          {tenantName && (
            <p className="mt-1 text-sm">
              <span className="text-muted-foreground">Tenant: </span>
              {renterId ? (
                <Link href={`/renters/${renterId}`} className="font-medium hover:underline">
                  {tenantName}
                </Link>
              ) : (
                tenantName
              )}
              {renterPhone && (
                <>
                  {" · "}
                  <a href={`tel:${renterPhone}`} className="text-primary hover:underline">
                    {renterPhone}
                  </a>
                </>
              )}
              {!renterPhone && renterEmail && (
                <>
                  {" · "}
                  <a href={`mailto:${renterEmail}`} className="text-primary hover:underline">
                    {renterEmail}
                  </a>
                </>
              )}
            </p>
          )}
          {ticket.priority && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusBadge status={ticket.priority} tone="info" />
            </div>
          )}
        </div>
        <TicketStatusSelect id={ticket.id} status={ticket.status} />
      </div>

      {ticket.description && (
        <p className="mt-4 rounded-xl border bg-muted/20 p-4 text-sm">{ticket.description}</p>
      )}

      {(hazard || !closed) && (
        <div className="mt-4">
          <HazardClock
            ticketId={ticket.id}
            level={hazard?.level ?? null}
            awareAt={hazard?.awareAt ?? null}
            saved={Boolean(parseHazard(ticket.hazard))}
            steps={
              hazard
                ? hazardSchedule(hazard).map((s) => ({ ...s, dueAt: s.dueAt?.toISOString() ?? null }))
                : []
            }
          />
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <WorkOrderPanel
          ticketId={ticket.id}
          workOrders={workOrders}
          contractors={contractors.map((c) => ({ id: c.id, name: c.name, warning: assignmentWarning(c, ticket) }))}
          staff={staff}
        />

        <div>
          <h2 className="font-semibold">Updates</h2>
          <div className="mt-3 space-y-2">
            {messages.map((m) => (
              <div key={m.id} className="rounded-xl border p-3 text-sm">
                <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>
                    {SENDER_LABEL[m.senderType] ?? humanize(m.senderType)} · {formatDateTime(m.createdAt)}
                  </span>
                  {m.channel === "email" && (
                    <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-foreground">By email</span>
                  )}
                  {(m.senderType === "contractor" || m.senderType === "landlord") && (
                    <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-foreground">By email · team only</span>
                  )}
                  {m.senderType === "staff" &&
                    (m.channel === "internal" ? (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900">Internal note</span>
                    ) : (
                      <span className="rounded bg-sky-100 px-1.5 py-0.5 font-medium text-sky-900">Sent to tenant</span>
                    ))}
                </p>
                <p className="mt-1 whitespace-pre-wrap">{m.body}</p>
              </div>
            ))}
            {!messages.length && (
              <p className="text-sm text-muted-foreground">No updates yet</p>
            )}
          </div>

          {imageDocs.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-medium">Photos</h3>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {imageDocs.map((doc) => (
                  <a
                    key={doc.id}
                    href={doc.url}
                    target="_blank"
                    rel="noreferrer"
                    className="overflow-hidden rounded-lg border bg-muted/30"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={doc.url}
                      alt={doc.filename ?? "Ticket photo"}
                      className="aspect-square w-full object-cover"
                    />
                  </a>
                ))}
              </div>
            </div>
          )}

          {otherDocs.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-medium">Files</h3>
              <ul className="mt-2 space-y-1 text-sm">
                {otherDocs.map((doc) => (
                  <li key={doc.id}>
                    <a href={doc.url} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                      {doc.filename ?? "File"}
                    </a>
                    <span className="text-muted-foreground"> · {humanize(doc.kind)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {emails.length > 0 && (
            <details className="mt-4 rounded-xl border p-3 text-sm">
              <summary className="cursor-pointer font-medium">Emails about this repair ({emails.length})</summary>
              <ul className="mt-2 divide-y">
                {emails.map((e) => (
                  <li key={e.id} className="py-2">
                    <p className="text-xs text-muted-foreground">
                      {e.direction === "out" ? `To ${e.toEmail}` : `From ${e.fromEmail ?? "unknown"}`} ·{" "}
                      {formatDateTime(e.createdAt)}
                      {e.status === "failed" && <span className="ml-1 font-medium text-destructive">Not sent</span>}
                    </p>
                    <p className="mt-0.5">{e.subject}</p>
                  </li>
                ))}
              </ul>
            </details>
          )}

          <div className="mt-4">
            <TicketMessageForm ticketId={ticket.id} />
          </div>
        </div>

      </div>
    </div>
  );
}
