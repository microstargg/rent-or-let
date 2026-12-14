import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaffPage, requireStaffSession } from "@/lib/auth/server";
import {
  getDefaultBranch,
  getTicketById,
  getWorkOrderById,
  listContractors,
  listDocumentsForEntity,
  listTicketMessages,
} from "@/lib/db/queries";
import { listAssignableStaff } from "@/lib/db/queries/notifications";
import { assignmentWarning } from "@/lib/maintenance/contractor-checks";
import { JOB_STAGE_LABEL, JOB_STAGE_TONE, TICKET_SOURCE_LABEL, jobStage } from "@/lib/maintenance/job-stage";
import { repairNextStep } from "@/lib/maintenance/repair-next-step";
import { StatusBadge } from "@/components/admin/admin-page";
import { JobScreenActions } from "@/components/admin/job-screen-actions";
import { displayPersonName } from "@/lib/person-name";
import { cn, formatDateTime, formatMoney } from "@/lib/utils";

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

function whenText(d: Date | string): string {
  return new Date(d).toLocaleString("en-GB", {
    timeZone: "Europe/London",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage();
  const { id } = await params;
  const [job, session, branch] = await Promise.all([getWorkOrderById(id), requireStaffSession(), getDefaultBranch()]);
  if (!job) notFound();
  const wo = job.workOrder;
  const me = session?.user.id ?? null;

  const [ticketRow, docs, messages, staff, contractors] = await Promise.all([
    getTicketById(wo.ticketId),
    listDocumentsForEntity("ticket", wo.ticketId),
    listTicketMessages(wo.ticketId),
    listAssignableStaff(),
    branch ? listContractors(branch.id) : Promise.resolve([]),
  ]);
  if (!ticketRow) notFound();
  const { ticket, propertyAddress, renterFirstName, renterLastName, renterPhone } = ticketRow;

  const stage = jobStage(wo);
  const staffName = (sid: string | null) => (sid ? (staff.find((s) => s.id === sid)?.name ?? "Former staff") : null);
  const assignee = staffName(wo.assigneeStaffId);
  const tenantName = renterFirstName || renterLastName ? displayPersonName(renterFirstName ?? "", renterLastName ?? "") : null;
  const isPhoto = (d: (typeof docs)[number]) => d.kind === "photo" || /\.(jpe?g|png|gif|webp|heic)$/i.test(d.filename ?? d.url);
  const photos = docs.filter(isPhoto);
  const files = docs.filter((d) => !isPhoto(d));
  const reply = obj(obj(wo.meta).contractor_response);
  const doneAt = stage === "to_check" && typeof reply.at === "string" ? new Date(reply.at) : null;
  const contractorNote = [...messages]
    .reverse()
    .find((m) => m.senderType === "contractor" && (!doneAt || m.createdAt >= new Date(doneAt.getTime() - 60_000)));
  // Photos and files that arrived with or after the contractor's "done".
  const afterDone = (d: (typeof docs)[number]) => Boolean(doneAt && d.createdAt && new Date(d.createdAt) >= new Date(doneAt.getTime() - 60_000));
  const step = repairNextStep(ticket.status, [
    { status: wo.status, contractorId: wo.contractorId, contractorName: job.contractorName, scheduledFor: wo.scheduledFor, meta: wo.meta },
  ]);
  const mapHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${propertyAddress} ${job.propertyPostcode ?? ""}`.trim())}`;

  const facts: { label: string; value: React.ReactNode }[] = [
    {
      label: "Where",
      value: (
        <>
          {propertyAddress}
          {ticket.locationArea ? ` · ${ticket.locationArea}` : ""}{" "}
          <a href={mapHref} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">
            Map
          </a>
        </>
      ),
    },
    ...(tenantName
      ? [
          {
            label: "Tenant",
            value: (
              <>
                {tenantName}
                {renterPhone && (
                  <>
                    {" "}
                    <a href={`tel:${renterPhone}`} className="font-medium text-primary hover:underline">
                      Call {renterPhone}
                    </a>
                  </>
                )}
              </>
            ),
          },
        ]
      : []),
    ...(stage === "staff"
      ? [{ label: "Doing it", value: wo.assigneeStaffId === me ? "You" : (assignee ?? "Nobody yet") }]
      : [
          {
            label: "Contractor",
            value: job.contractorName ? (
              <>
                {job.contractorName}
                {job.contractorPhone && (
                  <>
                    {" "}
                    <a href={`tel:${job.contractorPhone}`} className="font-medium text-primary hover:underline">
                      Call
                    </a>
                  </>
                )}
              </>
            ) : (
              "None yet"
            ),
          },
          { label: "Overseen by", value: wo.assigneeStaffId === me ? "You" : (assignee ?? "Nobody yet") },
        ]),
    ...(wo.scheduledFor ? [{ label: stage === "staff" ? "When" : "Visit", value: whenText(wo.scheduledFor) }] : []),
    ...(wo.costEstimate && stage !== "staff" ? [{ label: "Quote", value: formatMoney(Number(wo.costEstimate)) }] : []),
    {
      label: "From",
      value: `${TICKET_SOURCE_LABEL[ticket.source] ?? ticket.source}, ${formatDateTime(ticket.createdAt)}`,
    },
  ];

  return (
    <div className="mx-auto max-w-xl pb-28 md:pb-8 lg:max-w-5xl">
      <Link href="/jobs/board" className="text-sm text-muted-foreground hover:text-foreground">
        ← Jobs
      </Link>

      <header className="mt-2 border-b pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={JOB_STAGE_LABEL[stage]} tone={JOB_STAGE_TONE[stage]} />
          {ticket.isEmergency && <StatusBadge status="Emergency" tone="danger" />}
        </div>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">{ticket.summary}</h1>
      </header>

      {stage !== "staff" && stage !== "to_check" && stage !== "done" && stage !== "cancelled" && (
        <div
          className={cn(
            "mt-4 rounded-xl border px-4 py-3",
            step.tone === "action" ? "border-amber-300 bg-amber-50" : "border-sky-200 bg-sky-50"
          )}
        >
          <p className="font-semibold">{step.title}</p>
          {step.detail && <p className="mt-0.5 text-sm text-muted-foreground">{step.detail}</p>}
        </div>
      )}

      {stage === "to_check" && (
        <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
          <p className="font-semibold">{job.contractorName ?? "The contractor"} says it&apos;s done</p>
          <p className="mt-0.5 text-sm text-amber-900">
            {doneAt ? `Replied ${whenText(doneAt)}. ` : ""}
            {typeof reply.amount === "number" ? `Invoice ${formatMoney(reply.amount)}. ` : ""}
            Check the photos and invoice, or visit, then tap Checked.
          </p>
          {contractorNote && <p className="mt-2 whitespace-pre-wrap text-sm">&ldquo;{contractorNote.body.slice(0, 600)}&rdquo;</p>}
        </div>
      )}

      {/* Phone: one column. Desktop: details on the left, what to do on the right. */}
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6">
      <div className="min-w-0">
      <dl className="mt-4 divide-y rounded-xl border bg-card text-sm">
        {facts.map((f) => (
          <div key={f.label} className="flex gap-3 px-4 py-2.5">
            <dt className="w-24 shrink-0 text-muted-foreground">{f.label}</dt>
            <dd className="min-w-0 flex-1">{f.value}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-4 rounded-xl border bg-card p-4">
        <h2 className="text-base font-semibold">What&apos;s wrong</h2>
        <p className="mt-1 whitespace-pre-wrap text-sm">{ticket.description || "No details given."}</p>
        {photos.length > 0 && (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {photos.map((d) => (
              <a
                key={d.id}
                href={d.url}
                target="_blank"
                rel="noreferrer"
                className={cn("relative overflow-hidden rounded-lg border bg-muted/30", afterDone(d) && "ring-2 ring-amber-400")}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={d.url} alt={d.filename ?? "Photo"} className="aspect-square w-full object-cover" />
                {afterDone(d) && (
                  <span className="absolute bottom-1 left-1 rounded bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-900">New</span>
                )}
              </a>
            ))}
          </div>
        )}
        {files.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm">
            {files.map((d) => (
              <li key={d.id}>
                <a href={d.url} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">
                  {d.filename ?? "File"}
                </a>
                {afterDone(d) && <span className="ml-2 text-xs font-semibold text-amber-800">New</span>}
              </li>
            ))}
          </ul>
        )}
        {job.invoice && (
          <p className="mt-3 text-sm text-muted-foreground">
            Works invoice {formatMoney(Number(job.invoice.amount))} · {job.invoice.status.replaceAll("_", " ")}
          </p>
        )}
      </section>

      </div>
      <div className="lg:sticky lg:top-4">
      <JobScreenActions
        ticketId={ticket.id}
        jobId={wo.id}
        stage={stage}
        assigneeStaffId={wo.assigneeStaffId}
        me={me}
        finalCost={wo.finalCost}
        costEstimate={wo.costEstimate}
        clientCharge={wo.clientCharge}
        staff={staff}
        contractors={contractors.map((c) => ({
          id: c.id,
          name: c.name,
          trade: c.trade,
          email: c.email,
          warning: assignmentWarning(c, ticket),
        }))}
      />

      </div>
      </div>

      <p className="mt-6 text-center text-sm lg:text-left">
        <Link href={`/tickets/${ticket.id}`} className="font-medium text-primary hover:underline">
          Open full ticket ›
        </Link>
      </p>
    </div>
  );
}
