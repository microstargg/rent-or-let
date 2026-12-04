import { requireStaffPage, requireStaffSession } from "@/lib/auth/server";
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
import { TicketStatusControl } from "@/components/admin/ticket-status-select";
import { TICKET_SOURCE_LABEL } from "@/lib/maintenance/job-stage";
import { TicketMessageForm } from "@/components/admin/ticket-message-form";
import { TicketPhotoUpload } from "@/components/admin/ticket-photo-upload";
import { WorkOrderPanel } from "@/components/admin/work-order-panel";
import { assignmentWarning } from "@/lib/maintenance/contractor-checks";
import { listAssignableStaff } from "@/lib/db/queries/notifications";
import { StatusBadge } from "@/components/admin/admin-page";
import { HazardClock } from "@/components/admin/hazard-clock";
import { hazardForTicket, hazardSchedule, parseHazard } from "@/lib/tickets/hazard";
import { cn, formatDateTime, humanize } from "@/lib/utils";
import { displayPersonName } from "@/lib/person-name";
import { listEmailsForTicket } from "@/lib/db/queries/email";
import { repairNextStep } from "@/lib/maintenance/repair-next-step";
import { ContractorDocReader } from "@/components/admin/contractor-doc-reader";
import { documentReadingAvailable } from "@/lib/ai/document-reading";
import { mediaTypeFor } from "@/lib/ai/document-fields";

const SENDER: Record<string, { label: string; side: "left" | "right" }> = {
  renter: { label: "Tenant", side: "left" },
  tenant: { label: "Tenant", side: "left" },
  contractor: { label: "Contractor", side: "left" },
  landlord: { label: "Landlord", side: "left" },
  staff: { label: "You", side: "right" },
};


export default async function AdminTicketDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireStaffPage();
  const { id } = await params;
  const [branch, session] = await Promise.all([getDefaultBranch(), requireStaffSession()]);
  const me = session?.user.id ?? null;
  const ticketRow = await getTicketById(id);
  if (!ticketRow) notFound();

  const [messages, workOrders, contractors, docs, staff, emails, aiReading] = await Promise.all([
    listTicketMessages(id),
    listWorkOrders({ ticketId: id }),
    branch ? listContractors(branch.id) : [],
    listDocumentsForEntity("ticket", id),
    listAssignableStaff(),
    listEmailsForTicket(id, 30).catch(() => []),
    documentReadingAvailable().catch(() => false),
  ]);

  const { ticket, propertyAddress, renterFirstName, renterLastName, renterPhone, renterEmail, renterId } = ticketRow;
  const tenantName = renterFirstName || renterLastName ? displayPersonName(renterFirstName ?? "", renterLastName ?? "") : null;
  const hazard = hazardForTicket(ticket);
  const closed = ticket.status === "completed" || ticket.status === "cancelled";
  const photos = docs.filter((d) => d.kind === "photo" || /\.(jpe?g|png|gif|webp|heic)$/i.test(d.filename ?? d.url));
  const files = docs.filter((d) => !photos.includes(d));
  const openJobs = workOrders
    .filter((w) => w.workOrder.status !== "completed" && w.workOrder.status !== "cancelled")
    .map((w) => ({ id: w.workOrder.id, label: w.contractorName ?? "Job with no contractor" }));
  const readable = (d: (typeof docs)[number]) =>
    aiReading && (d.kind === "invoice" || d.kind === "document" || d.kind === "quote") && Boolean(mediaTypeFor(d.filename ?? d.url));
  const cachedRead = (d: (typeof docs)[number]) => {
    const r = (d.meta as { ai_read?: { suggestion?: Parameters<typeof ContractorDocReader>[0]["initial"] } } | null)?.ai_read;
    return r?.suggestion ?? null;
  };
  const step = repairNextStep(
    ticket.status,
    workOrders.map((w) => ({
      status: w.workOrder.status,
      contractorId: w.workOrder.contractorId,
      contractorName: w.contractorName,
      scheduledFor: w.workOrder.scheduledFor,
      meta: w.workOrder.meta,
      assigneeName: w.workOrder.assigneeStaffId
        ? w.workOrder.assigneeStaffId === me
          ? "You"
          : (staff.find((st) => st.id === w.workOrder.assigneeStaffId)?.name ?? null)
        : null,
    }))
  );

  return (
    <div className="mx-auto max-w-6xl">
      <Link href="/tickets" className="text-sm text-muted-foreground hover:text-foreground">
        ← Tickets
      </Link>

      {/* Header */}
      <header className="mt-2 flex flex-col gap-3 border-b pb-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {ticket.isEmergency && <StatusBadge status="Emergency" tone="danger" />}
            {ticket.priority && !ticket.isEmergency && (
              <StatusBadge status={`${humanize(ticket.priority)} priority`} tone={ticket.priority === "urgent" || ticket.priority === "high" ? "warning" : "neutral"} />
            )}
            {ticket.category && <StatusBadge status={humanize(ticket.category)} tone="neutral" />}
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight md:text-3xl">{ticket.summary}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            <Link href={`/properties/${ticket.propertyId}?tab=repairs`} className="font-medium text-foreground hover:underline">
              {propertyAddress}
            </Link>
            {ticket.locationArea && <> · {ticket.locationArea}</>}
            {" · "}
            {TICKET_SOURCE_LABEL[ticket.source] ?? "Reported"}, {formatDateTime(ticket.createdAt)}
          </p>
        </div>
        <div className="shrink-0">
          <TicketStatusControl id={ticket.id} status={ticket.status} openJobs={openJobs.length} />
        </div>
      </header>

      {/* What happens next */}
      <div
        className={cn(
          "mt-5 rounded-xl border px-4 py-3",
          step.tone === "action" && "border-amber-300 bg-amber-50",
          step.tone === "waiting" && "border-sky-200 bg-sky-50",
          step.tone === "done" && "border-emerald-200 bg-emerald-50"
        )}
      >
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {step.tone === "action" ? "Next step" : step.tone === "waiting" ? "Waiting on" : "Done"}
        </p>
        <p className="mt-0.5 font-semibold">{step.title}</p>
        {step.detail && <p className="mt-0.5 text-sm text-muted-foreground">{step.detail}</p>}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* Jobs first on phones: it's what people come here to do. */}
        <aside className="space-y-6 lg:order-2">
          <WorkOrderPanel
            ticketId={ticket.id}
            workOrders={workOrders}
            contractors={contractors.map((c) => ({
              id: c.id,
              name: c.name,
              trade: c.trade,
              email: c.email,
              warning: assignmentWarning(c, ticket),
            }))}
            staff={staff}
            me={me}
            closed={closed}
          />

          <section className="rounded-xl border bg-card p-4 text-sm">
            <h2 className="text-base font-semibold">Tenant</h2>
            {tenantName ? (
              <dl className="mt-2 space-y-1">
                <div>
                  {renterId ? (
                    <Link href={`/renters/${renterId}`} className="font-medium hover:underline">
                      {tenantName}
                    </Link>
                  ) : (
                    <span className="font-medium">{tenantName}</span>
                  )}
                </div>
                {renterPhone && (
                  <div>
                    <a href={`tel:${renterPhone}`} className="text-primary hover:underline">
                      {renterPhone}
                    </a>
                  </div>
                )}
                {renterEmail && (
                  <div className="truncate">
                    <a href={`mailto:${renterEmail}`} className="text-primary hover:underline">
                      {renterEmail}
                    </a>
                  </div>
                )}
                {ticket.tenancyId && (
                  <div className="pt-1">
                    <Link href={`/tenancies/${ticket.tenancyId}`} className="text-muted-foreground hover:underline">
                      View tenancy
                    </Link>
                  </div>
                )}
              </dl>
            ) : (
              <p className="mt-2 text-muted-foreground">No tenant on this ticket.</p>
            )}
          </section>
        </aside>

        <div className="min-w-0 space-y-6 lg:order-1">
          {/* The problem */}
          <section className="rounded-xl border bg-card p-4">
            <h2 className="text-base font-semibold">The problem</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm">{ticket.description || "No details given."}</p>

            {photos.length > 0 && (
              <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {photos.map((doc) => (
                  <a
                    key={doc.id}
                    href={doc.url}
                    target="_blank"
                    rel="noreferrer"
                    className="overflow-hidden rounded-lg border bg-muted/30"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={doc.url} alt={doc.filename ?? "Repair photo"} className="aspect-square w-full object-cover" />
                  </a>
                ))}
              </div>
            )}

            {files.length > 0 && (
              <ul className="mt-4 space-y-1 text-sm">
                {files.map((doc) => (
                  <li key={doc.id} className="flex flex-wrap items-center gap-2">
                    <a href={doc.url} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">
                      {doc.filename ?? "File"}
                    </a>
                    <span className="text-xs text-muted-foreground">{humanize(doc.kind)}</span>
                    {readable(doc) && (
                      <ContractorDocReader ticketId={ticket.id} documentId={doc.id} jobs={openJobs} initial={cachedRead(doc)} />
                    )}
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4">
              <TicketPhotoUpload ticketId={ticket.id} />
            </div>
          </section>

          {(hazard || !closed) && (
            <HazardClock
              ticketId={ticket.id}
              level={hazard?.level ?? null}
              awareAt={hazard?.awareAt ?? null}
              saved={Boolean(parseHazard(ticket.hazard))}
              steps={hazard ? hazardSchedule(hazard).map((s) => ({ ...s, dueAt: s.dueAt?.toISOString() ?? null })) : []}
            />
          )}

          {/* Conversation */}
          <section className="rounded-xl border bg-card">
            <div className="border-b px-4 py-3">
              <h2 className="text-base font-semibold">Messages</h2>
              <p className="text-xs text-muted-foreground">Tenant, contractor and landlord emails and replies, oldest first.</p>
            </div>
            <ol className="space-y-3 px-4 py-4">
              {messages.map((m) => {
                const base = SENDER[m.senderType] ?? { label: humanize(m.senderType), side: "left" as const };
                const contractor = m.senderType === "contractor" ? contractors.find((c) => c.id === m.senderId) : null;
                const who = {
                  ...base,
                  label: contractor
                    ? `${contractor.name} (contractor)`
                    : (m.senderType === "renter" || m.senderType === "tenant") && renterFirstName
                      ? `${renterFirstName} (tenant)`
                      : base.label,
                };
                const mine = who.side === "right";
                const teamOnly = m.channel === "internal" || m.senderType === "contractor" || m.senderType === "landlord";
                return (
                  <li key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                    <div
                      className={cn(
                        "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm",
                        mine
                          ? m.channel === "internal"
                            ? "rounded-br-sm border border-amber-200 bg-amber-50"
                            : "rounded-br-sm bg-primary text-primary-foreground"
                          : "rounded-bl-sm bg-muted"
                      )}
                    >
                      <p className={cn("text-xs", mine && m.channel !== "internal" ? "text-primary-foreground/80" : "text-muted-foreground")}>
                        <span className="font-medium">{who.label}</span>
                        {m.channel === "email" || m.senderType === "contractor" || m.senderType === "landlord" ? " · by email" : ""}
                        {mine && m.channel === "internal" ? " · team note" : ""}
                        {!mine && teamOnly ? " · team only" : ""}
                        {" · "}
                        {formatDateTime(m.createdAt)}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p>
                    </div>
                  </li>
                );
              })}
              {!messages.length && <li className="text-sm text-muted-foreground">No messages yet.</li>}
            </ol>
            <div className="border-t bg-muted/20 px-4 py-4">
              <TicketMessageForm ticketId={ticket.id} tenantEmail={renterEmail} />
            </div>
          </section>

          {emails.length > 0 && (
            <details className="rounded-xl border bg-card p-4 text-sm">
              <summary className="cursor-pointer font-semibold">Email log ({emails.length})</summary>
              <ul className="mt-2 divide-y">
                {emails.map((e) => (
                  <li key={e.id} className="py-2">
                    <p className="text-xs text-muted-foreground">
                      {e.direction === "out" ? `To ${e.toEmail}` : `From ${e.fromEmail ?? "unknown"}`} · {formatDateTime(e.createdAt)}
                      {e.status === "failed" && <span className="ml-1 font-medium text-destructive">Not sent</span>}
                    </p>
                    <p className="mt-0.5">{e.subject}</p>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
