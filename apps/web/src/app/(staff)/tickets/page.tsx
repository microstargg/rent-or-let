import { requireStaffPage, requireStaffSession } from "@/lib/auth/server";
import Link from "next/link";
import {
  searchTickets,
  getDefaultBranch,
  listAllProperties,
  listWorkOrders,
  listContractors,
  TICKET_LIST_PAGE_SIZE,
} from "@/lib/db/queries";
import { listAssignableStaff } from "@/lib/db/queries/notifications";
import { TicketCreateForm } from "@/components/admin/ticket-create-form";
import { AdminEntityDialog } from "@/components/admin/admin-entity-dialog";
import { AdminPagination, listBaseHref } from "@/components/admin/admin-pagination";
import { FilterChip } from "@/components/admin/admin-list-toolbar";
import { AdminEmptyState, AdminPageHeader, AdminSection, AdminTable, StatusBadge } from "@/components/admin/admin-page";
import { Button } from "@/components/ui/button";
import { cn, formatDateTime, humanize } from "@/lib/utils";
import { repairNextStep, type NextStep } from "@/lib/maintenance/repair-next-step";
import {
  TICKET_SOURCE_LABEL,
  TICKET_STATUS_LABEL,
  isOpenJobStatus,
  jobStage,
  ticketStatusTone,
} from "@/lib/maintenance/job-stage";

function age(created: Date | string) {
  const days = Math.floor((Date.now() - new Date(created).getTime()) / 86400000);
  if (days < 1) {
    const hours = Math.floor((Date.now() - new Date(created).getTime()) / 3600000);
    return hours < 1 ? "Just now" : `${hours}h`;
  }
  if (days < 14) return `${days}d`;
  if (days < 60) return `${Math.floor(days / 7)}w`;
  return `${Math.floor(days / 30)}mo`;
}

type Chip = "needs" | "waiting" | "check" | "open" | "closed";

const CHIPS: { key: Chip; label: string }[] = [
  { key: "needs", label: "Needs you" },
  { key: "waiting", label: "Waiting" },
  { key: "check", label: "To check" },
  { key: "open", label: "All open" },
  { key: "closed", label: "Closed" },
];

export default async function AdminTicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  await requireStaffPage();
  const params = await searchParams;
  const q = params.q?.trim() ?? "";
  const chip: Chip = (CHIPS.find((c) => c.key === params.status)?.key ?? "needs") as Chip;
  const page = Math.max(1, Number(params.page) || 1);

  const [branch, session] = await Promise.all([getDefaultBranch(), requireStaffSession()]);
  const me = session?.user.id ?? null;
  const closedView = chip === "closed";
  const [result, properties, jobs, staff, contractors] = await Promise.all([
    searchTickets({
      branchId: branch?.id,
      q,
      status: closedView ? "closed" : "open",
      // Open tickets are sorted into the chips here, so fetch them all. Agencies have tens, not thousands.
      page: closedView ? page : 1,
      pageSize: closedView ? TICKET_LIST_PAGE_SIZE : 1000,
    }),
    listAllProperties(),
    listWorkOrders({ branchId: branch?.id }),
    listAssignableStaff(),
    branch ? listContractors(branch.id) : Promise.resolve([]),
  ]);
  const staffName = (id: string | null) => (id ? (id === me ? "You" : (staff.find((s) => s.id === id)?.name ?? "Former staff")) : null);

  const jobsByTicket = new Map<string, typeof jobs>();
  for (const j of jobs) {
    const list = jobsByTicket.get(j.workOrder.ticketId) ?? [];
    list.push(j);
    jobsByTicket.set(j.workOrder.ticketId, list);
  }

  const rows = result.rows.map((r) => {
    const tJobs = jobsByTicket.get(r.ticket.id) ?? [];
    const step = repairNextStep(
      r.ticket.status,
      tJobs.map((w) => ({
        status: w.workOrder.status,
        contractorId: w.workOrder.contractorId,
        contractorName: w.contractorName,
        scheduledFor: w.workOrder.scheduledFor,
        meta: w.workOrder.meta,
        assigneeName: staffName(w.workOrder.assigneeStaffId),
      }))
    );
    const open = tJobs.filter((w) => isOpenJobStatus(w.workOrder.status));
    const current = open[0] ?? tJobs[0] ?? null;
    const toCheck = open.some((w) => jobStage(w.workOrder) === "to_check");
    const kind: Chip = toCheck ? "check" : step.tone === "action" ? "needs" : "waiting";
    let jobText = "None yet";
    if (current) {
      const stage = jobStage(current.workOrder);
      const who = stage === "staff" ? (staffName(current.workOrder.assigneeStaffId) ?? "Staff, nobody yet") : (current.contractorName ?? "No contractor");
      const overseer = stage !== "staff" ? staffName(current.workOrder.assigneeStaffId) : null;
      jobText = [who, overseer].filter(Boolean).join(" · ") + (open.length > 1 ? ` (+${open.length - 1})` : "");
    }
    return { ...r, step, kind, jobText };
  });

  const counts: Record<Chip, number> = {
    needs: rows.filter((r) => !closedView && r.kind === "needs").length,
    waiting: rows.filter((r) => !closedView && r.kind === "waiting").length,
    check: rows.filter((r) => !closedView && r.kind === "check").length,
    open: closedView ? 0 : rows.length,
    closed: 0,
  };
  const shown = closedView
    ? rows
    : rows
        .filter((r) => chip === "open" || r.kind === chip)
        .sort((a, b) => Number(b.ticket.isEmergency) - Number(a.ticket.isEmergency));

  const chipHref = (key: Chip) => listBaseHref("/tickets", { q: q || null, status: key === "needs" ? null : key });
  const baseHref = listBaseHref("/tickets", { q: q || null, status: params.status || null });
  const tone = (s: NextStep) => (s.tone === "action" ? "text-amber-800" : s.tone === "done" ? "text-emerald-700" : "text-sky-800");

  return (
    <div>
      <AdminPageHeader
        title="Tickets"
        description="What's wrong at each property. Give out a job from the ticket; the ticket closes itself when the last job is done."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm" className="min-h-11">
              <Link href="/jobs/board">Jobs</Link>
            </Button>
            <AdminEntityDialog triggerLabel="New ticket" title="New ticket" description="Log a repair or problem, and give out the job now if you know who's doing it.">
              <TicketCreateForm
                compact
                properties={properties.map((p) => ({ id: p.id, label: p.displayAddress }))}
                staff={staff}
                me={me}
                contractors={contractors.map((c) => ({ id: c.id, name: c.name, trade: c.trade, email: c.email }))}
              />
            </AdminEntityDialog>
          </div>
        }
      />

      <AdminSection title="Tickets">
        <div className="flex flex-wrap items-center gap-2">
          {CHIPS.map((c) => (
            <FilterChip
              key={c.key}
              href={chipHref(c.key)}
              active={chip === c.key}
              label={c.key === "closed" || closedView ? c.label : `${c.label} · ${counts[c.key]}`}
            />
          ))}
          <form method="get" className="ml-auto flex min-w-0 gap-2">
            {params.status && <input type="hidden" name="status" value={params.status} />}
            <label htmlFor="ticket-q" className="sr-only">
              Search tickets
            </label>
            <input
              id="ticket-q"
              name="q"
              defaultValue={q}
              placeholder="Search summary, address, postcode…"
              className="h-9 w-56 min-w-0 rounded-md border bg-background px-3 text-sm"
            />
          </form>
        </div>

        {shown.length ? (
          <div className="mt-3">
            <AdminTable headers={["Ticket", "Property", "From", "Job", closedView ? "Status" : "Next step", "Age"]}>
              {shown.map(({ ticket, propertyAddress, step, jobText }) => (
                <tr key={ticket.id} className="row-link align-top">
                  <td className="px-4 py-3">
                    <Link href={`/tickets/${ticket.id}`} className="row-link-main">
                      {ticket.summary}
                    </Link>
                    {ticket.isEmergency && <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs font-medium text-red-800">Emergency</span>}
                    {(ticket.category || ticket.priority === "high" || ticket.priority === "urgent") && (
                      <p className="text-xs text-muted-foreground">
                        {[ticket.category ? humanize(ticket.category) : null, ticket.priority === "high" || ticket.priority === "urgent" ? `${humanize(ticket.priority)} priority` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{propertyAddress}</td>
                  <td className="px-4 py-3">
                    <span className="whitespace-nowrap rounded bg-muted px-1.5 py-0.5 text-xs font-medium">{TICKET_SOURCE_LABEL[ticket.source] ?? humanize(ticket.source)}</span>
                  </td>
                  <td className="px-4 py-3">{jobText === "None yet" ? <span className="text-muted-foreground">None yet</span> : jobText}</td>
                  <td className="px-4 py-3">
                    {closedView ? (
                      <StatusBadge status={TICKET_STATUS_LABEL[ticket.status] ?? ticket.status} tone={ticketStatusTone(ticket.status)} />
                    ) : (
                      <span className={cn("font-medium", tone(step))}>{step.title}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted-foreground" title={formatDateTime(ticket.createdAt)}>
                    {age(ticket.createdAt)}
                  </td>
                </tr>
              ))}
            </AdminTable>
            {closedView && <AdminPagination page={page} total={result.total} baseHref={baseHref} />}
          </div>
        ) : (
          <div className="mt-3">
            <AdminEmptyState
              title={q ? "No tickets match" : chip === "needs" ? "Nothing needs you" : chip === "check" ? "Nothing to check" : chip === "waiting" ? "Nothing waiting" : "No tickets"}
              description={q ? `Nothing found for “${q}”.` : chip === "needs" ? "Every open ticket has someone on it." : "Try another filter."}
            >
              {q && (
                <Button asChild variant="outline" size="sm" className="min-h-11">
                  <Link href={chipHref(chip)}>Clear search</Link>
                </Button>
              )}
            </AdminEmptyState>
          </div>
        )}
        {!closedView && rows.length > 0 && (
          <p className="mt-3 text-xs text-muted-foreground">
            Needs you: no job yet, nobody doing it, or the landlord said no. Waiting: on a contractor, the landlord or a booked visit.
          </p>
        )}
      </AdminSection>
    </div>
  );
}
