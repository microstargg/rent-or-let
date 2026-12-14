/**
 * Where a job (work order) is, and what that means for its ticket.
 * Pure functions, safe in client components.
 *
 * A job is done either by a member of staff (meta.doer = "staff") or by a contractor,
 * with a member of staff (assignee) overseeing it. When a contractor says it's done,
 * the overseer checks it before it's completed.
 */

export interface StageJob {
  status: string;
  contractorId: string | null;
  assigneeStaffId?: string | null;
  scheduledFor: Date | string | null;
  meta?: unknown;
}

export type JobStage =
  | "staff" // a member of staff is doing it
  | "needs_contractor" // contractor job with nobody picked (or they declined)
  | "contractor_reply" // emailed, waiting for accept and a date
  | "landlord" // quote waiting for the landlord
  | "landlord_declined"
  | "booked" // contractor visit booked
  | "to_check" // contractor says done, overseer to check
  | "done"
  | "cancelled";

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

export function jobDoer(meta: unknown): "staff" | "contractor" {
  return obj(meta).doer === "staff" ? "staff" : "contractor";
}

export function isOpenJobStatus(status: string): boolean {
  return status !== "completed" && status !== "cancelled";
}

export function jobStage(job: StageJob): JobStage {
  if (job.status === "completed") return "done";
  if (job.status === "cancelled") return "cancelled";
  const meta = obj(job.meta);
  if (jobDoer(meta) === "staff" && !job.contractorId) return "staff";
  if (job.contractorId && obj(meta.contractor_response).action === "done") return "to_check";
  if (job.status === "awaiting_approval") {
    return obj(meta.landlord_response).action === "declined" ? "landlord_declined" : "landlord";
  }
  if (!job.contractorId) return "needs_contractor";
  if (job.scheduledFor) return "booked";
  return "contractor_reply";
}

export const JOB_STAGE_LABEL: Record<JobStage, string> = {
  staff: "Staff job",
  needs_contractor: "Needs a contractor",
  contractor_reply: "Waiting for contractor",
  landlord: "Waiting for landlord",
  landlord_declined: "Landlord declined",
  booked: "Visit booked",
  to_check: "To check",
  done: "Done",
  cancelled: "Cancelled",
};

export const JOB_STAGE_TONE: Record<JobStage, "neutral" | "success" | "warning" | "danger" | "info"> = {
  staff: "info",
  needs_contractor: "warning",
  contractor_reply: "info",
  landlord: "info",
  landlord_declined: "warning",
  booked: "info",
  to_check: "warning",
  done: "success",
  cancelled: "neutral",
};

// ---------------------------------------------------------------------------
// Ticket status, worked out from its jobs
// ---------------------------------------------------------------------------

/** Stored ticket statuses. "completed" is shown as Closed. */
export const TICKET_STATUSES = ["open", "in_progress", "to_check", "completed", "cancelled"] as const;

export const TICKET_STATUS_LABEL: Record<string, string> = {
  open: "Open",
  in_progress: "In progress",
  to_check: "To check",
  completed: "Closed",
  cancelled: "Cancelled",
  // Before December 2026 the status was set by hand.
  new: "Open",
  triaged: "Open",
  scheduled: "In progress",
};

/** What a tenant or landlord sees: they don't need the office's check step. */
export const TICKET_STATUS_PUBLIC_LABEL: Record<string, string> = {
  ...TICKET_STATUS_LABEL,
  to_check: "In progress",
  completed: "Fixed",
};

export function ticketStatusTone(status: string): "neutral" | "success" | "warning" | "danger" | "info" {
  const s = normaliseTicketStatus(status);
  if (s === "completed") return "success";
  if (s === "cancelled") return "neutral";
  if (s === "to_check") return "warning";
  return "info";
}

export function normaliseTicketStatus(status: string): string {
  if (status === "new" || status === "triaged") return "open";
  if (status === "scheduled") return "in_progress";
  return status;
}

export function isClosedTicketStatus(status: string): boolean {
  return status === "completed" || status === "cancelled";
}

/**
 * The ticket's status from its jobs. Only Close, Cancel and Reopen are done by hand.
 * `justCompleted` is true when a job has just been completed, which closes the ticket
 * once nothing else is open.
 */
export function ticketStatusFromJobs(current: string, jobs: StageJob[], justCompleted = false): string {
  if (current === "cancelled") return "cancelled";
  const open = jobs.filter((j) => isOpenJobStatus(j.status));
  if (open.length) return open.some((j) => jobStage(j) === "to_check") ? "to_check" : "in_progress";
  const cur = normaliseTicketStatus(current);
  if (cur === "completed" || justCompleted) return jobs.length ? "completed" : cur;
  if (cur === "open") return "open";
  // Was in progress, and the last open job went away (cancelled): closed if anything got done.
  return jobs.some((j) => j.status === "completed") ? "completed" : "open";
}

/** Where a ticket came from, in a word or two. */
export const TICKET_SOURCE_LABEL: Record<string, string> = {
  portal: "Tenant portal",
  email: "Email",
  staff: "Office",
  phone: "Phone",
  inspection: "Inspection",
  planned: "Planned work",
  refurb: "Refurb",
};
