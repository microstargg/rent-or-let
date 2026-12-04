import Link from "next/link";
import { listWorkOrders, getDefaultBranch, listContractors } from "@/lib/db/queries";
import { Button } from "@/components/ui/button";
import { AdminEmptyState, AdminPageHeader, AdminSection } from "@/components/admin/admin-page";
import { NewTaskDialog } from "@/components/admin/new-task-dialog";
import { TaskCardActions } from "@/components/admin/task-card-actions";
import { listAssignableStaff, listBoardTasks } from "@/lib/db/queries/notifications";
import { requireStaffSession, requireStaffPage } from "@/lib/auth/server";
import { londonDateKey } from "@/lib/notifications/preferences";
import { cn, formatDay, humanize } from "@/lib/utils";
import { listUpcomingSchedules } from "@/lib/maintenance/schedules";
import { RoutineInspectionsButton } from "@/components/admin/routine-inspections-button";
import { JOB_STAGE_LABEL, isOpenJobStatus, jobStage, type JobStage } from "@/lib/maintenance/job-stage";

/** On a desktop each row lines up as a table: avatar, job, property, who, when, status. */
const ROW_GRID =
  "lg:grid lg:grid-cols-[2.25rem_minmax(0,2.2fr)_minmax(0,1.8fr)_minmax(0,1.4fr)_minmax(0,1fr)_8rem] lg:gap-4";

type Group = "to_check" | "sort" | "today" | "coming" | "waiting";

const GROUPS: { key: Group; title: string; hint: string }[] = [
  { key: "to_check", title: "To check", hint: "The contractor says it's done. Check it, then mark it checked." },
  { key: "sort", title: "Needs sorting", hint: "No one is doing these yet, or the landlord said no." },
  { key: "today", title: "Today", hint: "Due today or overdue." },
  { key: "coming", title: "Coming up", hint: "" },
  { key: "waiting", title: "Waiting", hint: "On a contractor's reply or the landlord's approval." },
];

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

function timeText(d: Date | string): string {
  const date = new Date(d);
  const day = londonDateKey(date);
  const today = londonDateKey();
  const time = date.toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "numeric", minute: "2-digit" });
  if (day === today) return time === "0:00" ? "today" : time;
  return `${date.toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" })}${time === "0:00" ? "" : `, ${time}`}`;
}

interface JobItem {
  kind: "job";
  id: string;
  group: Group;
  sortKey: number;
  stage: JobStage;
  title: string;
  address: string;
  who: string;
  whoInitials: string;
  contractor: boolean;
  line: string;
  whoCol: string;
  overseer: string | null;
  whenCol: string | null;
  urgent: boolean;
  overdue: boolean;
  assignee: string | null;
}

interface TaskItem {
  kind: "task";
  id: string;
  group: Group;
  sortKey: number;
  row: Awaited<ReturnType<typeof listBoardTasks>>[number];
  overdue: boolean;
  assignee: string | null;
}

export default async function JobsBoardPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; who?: string; q?: string; trade?: string }>;
}) {
  await requireStaffPage();
  const params = await searchParams;
  const [branch, session] = await Promise.all([getDefaultBranch(), requireStaffSession()]);
  const me = session?.user.id ?? null;
  // Old links used view=all/open/today/tasks/awaiting; they now land on Everyone.
  const view = params.view === "unassigned" || params.view === "planned" ? params.view : params.view && params.view !== "mine" ? "all" : "mine";

  const [jobs, contractors, staff, tasks, planned] = await Promise.all([
    listWorkOrders({ branchId: branch?.id }),
    branch ? listContractors(branch.id) : Promise.resolve([]),
    listAssignableStaff(),
    branch ? listBoardTasks(branch.id) : Promise.resolve([]),
    branch && view === "planned" ? listUpcomingSchedules(branch.id, 60).catch(() => []) : Promise.resolve([]),
  ]);
  const staffName = (id: string | null) => (id ? (staff.find((s) => s.id === id)?.name ?? "Former staff") : null);
  const trades = [...new Set(contractors.map((c) => c.trade).filter(Boolean))] as string[];
  const today = londonDateKey();
  const q = params.q?.trim().toLowerCase() ?? "";

  const jobItems: JobItem[] = jobs
    .filter(({ workOrder }) => isOpenJobStatus(workOrder.status))
    .filter(({ contractorName }) => {
      if (!params.trade) return true;
      return contractors.find((c) => c.name === contractorName)?.trade === params.trade;
    })
    .map(({ workOrder, contractorName, ticketSummary, ticketPriority, ticketEmergency, propertyAddress }) => {
      const stage = jobStage(workOrder);
      const day = workOrder.scheduledFor ? londonDateKey(new Date(workOrder.scheduledFor)) : null;
      const group: Group =
        stage === "to_check"
          ? "to_check"
          : stage === "needs_contractor" || stage === "landlord_declined"
            ? "sort"
            : stage === "staff" || stage === "booked"
              ? day && day <= today
                ? "today"
                : "coming"
              : "waiting";
      const assignee = staffName(workOrder.assigneeStaffId);
      const isStaff = stage === "staff";
      const who = isStaff
        ? workOrder.assigneeStaffId === me
          ? "You"
          : (assignee ?? "Nobody")
        : (contractorName ?? "No contractor");
      const parts = [
        propertyAddress,
        isStaff ? (workOrder.assigneeStaffId === me ? "you're doing it" : assignee ? `${assignee} doing it` : "no one yet") : who,
        workOrder.scheduledFor && (group === "today" || group === "coming") ? timeText(workOrder.scheduledFor) : null,
        group === "waiting" || group === "sort" ? JOB_STAGE_LABEL[stage].toLowerCase() : null,
        !isStaff && workOrder.assigneeStaffId && workOrder.assigneeStaffId !== me ? `${assignee} overseeing` : null,
      ].filter(Boolean);
      return {
        kind: "job" as const,
        id: workOrder.id,
        group,
        sortKey: workOrder.scheduledFor ? new Date(workOrder.scheduledFor).getTime() : Number.MAX_SAFE_INTEGER - 1,
        stage,
        title: ticketSummary,
        address: propertyAddress,
        who,
        whoInitials: isStaff ? (who === "You" ? "You" : initials(who)) : initials(contractorName ?? "?"),
        contractor: !isStaff,
        line: parts.join(" · "),
        whoCol: who,
        overseer: !isStaff ? (workOrder.assigneeStaffId === me ? "You" : assignee) : null,
        whenCol: workOrder.scheduledFor ? timeText(workOrder.scheduledFor) : null,
        urgent: ticketEmergency || ticketPriority === "urgent" || ticketPriority === "high",
        overdue: Boolean(day && day < today),
        assignee: workOrder.assigneeStaffId,
      };
    });

  const taskItems: TaskItem[] = params.trade
    ? []
    : tasks.map((row) => {
        const day = row.task.dueAt ? londonDateKey(new Date(row.task.dueAt)) : null;
        return {
          kind: "task" as const,
          id: row.task.id,
          group: day && day <= today ? "today" : "coming",
          sortKey: row.task.dueAt ? new Date(row.task.dueAt).getTime() : Number.MAX_SAFE_INTEGER,
          row,
          overdue: Boolean(day && day < today),
          assignee: row.task.assigneeStaffId,
        };
      });

  const all = [...jobItems, ...taskItems];
  const searchHit = (i: JobItem | TaskItem) => {
    if (!q) return true;
    const hay =
      i.kind === "job"
        ? `${i.title} ${i.address} ${i.who}`
        : `${i.row.task.title} ${i.row.task.notes ?? ""} ${i.row.propertyAddress ?? ""}`;
    return hay.toLowerCase().includes(q);
  };
  const mineCount = all.filter((i) => i.assignee === me).length;
  const unassignedCount = all.filter((i) => !i.assignee).length;
  const shown = all
    .filter((i) => (view === "mine" ? i.assignee === me : view === "unassigned" ? !i.assignee : true))
    .filter((i) => (view === "all" && params.who ? i.assignee === params.who : true))
    .filter(searchHit)
    .sort((a, b) => a.sortKey - b.sortKey);

  function href(next: Record<string, string | null>) {
    const sp = new URLSearchParams();
    const merged = { view: view === "mine" ? null : view, q: params.q ?? null, trade: params.trade ?? null, who: params.who ?? null, ...next };
    for (const [k, v] of Object.entries(merged)) if (v) sp.set(k, v);
    const qs = sp.toString();
    return qs ? `/jobs/board?${qs}` : "/jobs/board";
  }
  const filterCount = [params.q, params.trade, view === "all" ? params.who : null].filter(Boolean).length;
  const firstName = staffName(me)?.split(" ")[0];

  const tabs = [
    { key: "mine", label: "Mine", count: mineCount },
    { key: "all", label: "Everyone", count: all.length },
    { key: "unassigned", label: "Not assigned", count: unassignedCount },
  ];

  return (
    <div className="mx-auto max-w-3xl lg:max-w-none">
      <AdminPageHeader
        title="Jobs"
        description={
          view === "mine"
            ? `${firstName ? `${firstName}, here are your` : "Your"} jobs and tasks, most urgent first.`
            : "Jobs and tasks for the whole team."
        }
        actions={
          <>
            <Button asChild variant="outline" size="sm" className="min-h-11">
              <Link href="/tickets">Tickets</Link>
            </Button>
            <NewTaskDialog staff={staff} currentStaffId={me} />
          </>
        }
      />

      {view !== "planned" && (
        <>
          <div className="lg:mt-4 lg:flex lg:items-start lg:gap-3">
          <nav aria-label="Whose jobs" className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1 lg:mt-0 lg:w-[30rem] lg:shrink-0">
            {tabs.map((t) => (
              <Link
                key={t.key}
                href={href({ view: t.key === "mine" ? null : t.key, who: null })}
                aria-current={view === t.key ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium",
                  view === t.key ? "bg-primary text-primary-foreground shadow-sm" : "text-foreground hover:bg-background"
                )}
              >
                {t.label}
                <span className={cn("text-xs", view === t.key ? "text-primary-foreground/80" : "text-muted-foreground")}>{t.count}</span>
              </Link>
            ))}
          </nav>

          <details className="mt-3 lg:mt-1 lg:min-w-0 lg:flex-1">
            <summary
              className={cn(
                "inline-flex min-h-9 cursor-pointer list-none items-center rounded-full border px-3 text-sm",
                filterCount ? "border-primary bg-primary/10 font-medium text-primary" : "hover:bg-muted"
              )}
            >
              Filter{filterCount ? ` (${filterCount})` : ""}
            </summary>
            <form method="get" className="mt-2 grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3">
              {view !== "mine" && <input type="hidden" name="view" value={view} />}
              <label className="block text-sm">
                <span className="font-medium">Search</span>
                <input name="q" defaultValue={params.q ?? ""} placeholder="Address, job or contractor" className="mt-1 h-11 w-full rounded-md border bg-background px-2 text-base sm:text-sm" />
              </label>
              {trades.length > 0 && (
                <label className="block text-sm">
                  <span className="font-medium">Trade</span>
                  <select name="trade" defaultValue={params.trade ?? ""} className="mt-1 h-11 w-full rounded-md border bg-background px-2 text-base sm:text-sm">
                    <option value="">Any</option>
                    {trades.map((t) => (
                      <option key={t} value={t}>
                        {humanize(t)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {view === "all" && staff.length > 1 && (
                <label className="block text-sm">
                  <span className="font-medium">Person</span>
                  <select name="who" defaultValue={params.who ?? ""} className="mt-1 h-11 w-full rounded-md border bg-background px-2 text-base sm:text-sm">
                    <option value="">Anyone</option>
                    {staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.id === me ? `${s.name} (you)` : s.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="flex items-end gap-2 sm:col-span-3">
                <button type="submit" className="h-11 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">
                  Show
                </button>
                <Link href={href({ q: null, trade: null, who: null })} className="px-2 py-3 text-sm text-muted-foreground hover:underline">
                  Clear
                </Link>
              </div>
            </form>
          </details>
          </div>

          {shown.length ? (
            <div className="mt-4 space-y-5">
              <div aria-hidden className={cn(ROW_GRID, "hidden px-3 text-xs font-medium text-muted-foreground lg:grid")}>
                <span />
                <span>Job</span>
                <span>Property</span>
                <span>Who</span>
                <span>When</span>
                <span />
              </div>
              {GROUPS.map((g) => {
                const items = shown.filter((i) => i.group === g.key);
                if (!items.length) return null;
                return (
                  <section key={g.key} aria-labelledby={`grp-${g.key}`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 id={`grp-${g.key}`} className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                        {g.title}
                      </h2>
                      <span className="text-xs text-muted-foreground">{items.length}</span>
                    </div>
                    {g.hint && <p className="sr-only">{g.hint}</p>}
                    <ul className="mt-2 space-y-2">
                      {items.map((i) =>
                        i.kind === "job" ? (
                          <li key={i.id}>
                            <Link
                              href={`/jobs/${i.id}`}
                              className={cn(
                                "flex min-h-14 items-center gap-3 rounded-xl border bg-card px-3 py-2.5 hover:bg-muted/40",
                                ROW_GRID,
                                "lg:min-h-12 lg:rounded-lg lg:py-2",
                                i.group === "to_check" && "border-amber-300"
                              )}
                            >
                              <span
                                aria-hidden
                                className={cn(
                                  "flex size-9 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                                  i.contractor ? "bg-amber-100 text-amber-900" : "bg-primary/10 text-primary"
                                )}
                              >
                                {i.whoInitials}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-medium">{i.title}</span>
                                <span className="block truncate text-xs text-muted-foreground lg:hidden">{i.line}</span>
                              </span>
                              <span className="hidden truncate text-sm text-muted-foreground lg:block">{i.address}</span>
                              <span className="hidden min-w-0 text-sm lg:block">
                                <span className="block truncate">{i.whoCol}</span>
                                {i.overseer && <span className="block truncate text-xs text-muted-foreground">Overseen by {i.overseer}</span>}
                              </span>
                              <span className="hidden truncate text-sm lg:block">{i.whenCol ?? <span className="text-muted-foreground">No date</span>}</span>
                              <span className="flex shrink-0 justify-end lg:w-full">
                              {i.group === "to_check" ? (
                                <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Check</span>
                              ) : i.overdue ? (
                                <span className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">Overdue</span>
                              ) : i.urgent ? (
                                <span className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">Urgent</span>
                              ) : (
                                <span className="hidden truncate text-xs text-muted-foreground lg:block">{JOB_STAGE_LABEL[i.stage]}</span>
                              )}
                              </span>
                            </Link>
                          </li>
                        ) : (
                          <li key={i.id}>
                            <details className="group rounded-xl border bg-card">
                              <summary className={cn("flex min-h-14 cursor-pointer list-none items-center gap-3 px-3 py-2.5 lg:min-h-12 lg:py-2", ROW_GRID)}>
                                <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground">
                                  {i.assignee === me ? "You" : i.assignee ? initials(staffName(i.assignee) ?? "?") : "—"}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-medium">{i.row.task.title}</span>
                                  <span className="block truncate text-xs text-muted-foreground lg:hidden">
                                    {[
                                      "Task",
                                      i.row.propertyAddress ?? (i.row.complianceType ? humanize(i.row.complianceType) : null),
                                      i.row.task.dueAt ? `due ${formatDay(i.row.task.dueAt)}` : null,
                                      i.assignee && i.assignee !== me ? staffName(i.assignee) : null,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </span>
                                </span>
                                <span className="hidden truncate text-sm text-muted-foreground lg:block">
                                  {i.row.propertyAddress ?? (i.row.complianceType ? humanize(i.row.complianceType) : "Office task")}
                                </span>
                                <span className="hidden truncate text-sm lg:block">{i.assignee === me ? "You" : (staffName(i.assignee) ?? "Nobody")}</span>
                                <span className="hidden truncate text-sm lg:block">
                                  {i.row.task.dueAt ? `Due ${formatDay(i.row.task.dueAt)}` : <span className="text-muted-foreground">No date</span>}
                                </span>
                                <span className="flex shrink-0 justify-end lg:w-full">
                                  {i.overdue ? (
                                    <span className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">Overdue</span>
                                  ) : (
                                    <span className="hidden text-xs text-muted-foreground lg:block">Task</span>
                                  )}
                                </span>
                              </summary>
                              <div className="border-t px-3 pb-3">
                                {i.row.task.notes && <p className="mt-2 whitespace-pre-line text-sm">{i.row.task.notes}</p>}
                                <TaskCardActions
                                  taskId={i.row.task.id}
                                  assigneeStaffId={i.row.task.assigneeStaffId}
                                  dueAt={i.row.task.dueAt}
                                  href={i.row.href}
                                  staff={staff}
                                />
                              </div>
                            </details>
                          </li>
                        )
                      )}
                    </ul>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="mt-4">
              <AdminEmptyState
                title={filterCount ? "Nothing matches" : view === "mine" ? "Nothing on your list" : view === "unassigned" ? "Everything has someone on it" : "No open jobs or tasks"}
                description={view === "mine" ? "Jobs and tasks given to you show here. Check Not assigned for anything nobody has picked up." : "Give out a job from a ticket, or add a task."}
              />
            </div>
          )}

          <p className="mt-8 border-t pt-4 text-sm">
            <Link href="/jobs/board?view=planned" className="font-medium text-primary hover:underline">
              Planned maintenance ›
            </Link>
            <span className="text-muted-foreground"> Boiler services, gas checks and routine inspections due in the next 60 days.</span>
          </p>
        </>
      )}

      {view === "planned" && (
        <AdminSection
          title="Planned maintenance"
          description="Repeating jobs and inspections due in the next 60 days. Each becomes a ticket and job on its own. Set them up on a property's Repairs tab."
          actions={
            <>
              <Button asChild variant="outline" size="sm" className="min-h-11">
                <Link href="/jobs/board">← Jobs</Link>
              </Button>
              <RoutineInspectionsButton staff={staff} />
            </>
          }
        >
          {planned.length ? (
            <ul className="divide-y rounded-xl border bg-card">
              {planned.map((p) => (
                <li key={p.schedule.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">{p.schedule.title}</p>
                    <p className="text-sm text-muted-foreground">
                      <Link href={`/properties/${p.schedule.propertyId}?tab=repairs`} className="hover:underline">
                        {p.propertyAddress}
                      </Link>
                      {p.contractorName ? ` · ${p.contractorName}` : ""}
                      {p.schedule.assigneeStaffId ? ` · ${staffName(p.schedule.assigneeStaffId)}` : ""}
                    </p>
                  </div>
                  <div className="text-right text-sm">
                    <p className="font-medium">Due {formatDay(p.due)}</p>
                    <p className="text-muted-foreground">{p.booked ? "Created" : p.schedule.kind === "inspection" ? "Inspection" : "Job"}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <AdminEmptyState
              title="Nothing planned in the next 60 days"
              description="Open a property's Repairs tab to add a boiler service, gas safety check or routine inspection."
            />
          )}
        </AdminSection>
      )}
    </div>
  );
}
