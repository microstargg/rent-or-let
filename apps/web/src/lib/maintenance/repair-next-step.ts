/** What a ticket needs next, in one line, for the banner on the ticket page and the tickets list. */

import { jobDoer } from "./job-stage";

export interface NextStepJob {
  status: string;
  contractorId: string | null;
  contractorName: string | null;
  scheduledFor: Date | string | null;
  meta: unknown;
  /** Who's doing a staff job, or overseeing a contractor's. */
  assigneeName?: string | null;
}

export interface NextStep {
  tone: "action" | "waiting" | "done";
  title: string;
  detail?: string;
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

function visitText(at: Date | string): string {
  const d = new Date(at);
  return d.toLocaleString("en-GB", {
    timeZone: "Europe/London",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function repairNextStep(ticketStatus: string, jobs: NextStepJob[]): NextStep {
  if (ticketStatus === "cancelled") return { tone: "done", title: "This ticket was cancelled" };
  const open = jobs.filter((j) => j.status !== "completed" && j.status !== "cancelled");

  if (!jobs.length) {
    if (ticketStatus === "completed") return { tone: "done", title: "Closed" };
    return {
      tone: "action",
      title: "Give out the job",
      detail: "Choose a member of staff to do it, or a contractor. A contractor is emailed and can reply to accept, decline or say it's done.",
    };
  }
  if (!open.length) {
    return ticketStatus === "completed"
      ? { tone: "done", title: "Closed" }
      : { tone: "action", title: "All jobs are finished", detail: "Close the ticket when you're happy, or add another job." };
  }

  const job = open[0];
  const meta = obj(job.meta);
  const reply = obj(meta.contractor_response);
  const name = job.contractorName ?? "The contractor";

  if (jobDoer(job.meta) === "staff" && !job.contractorId) {
    const when = job.scheduledFor ? ` on ${visitText(job.scheduledFor)}` : "";
    return job.assigneeName
      ? { tone: "waiting", title: `${job.assigneeName === "You" ? "You're" : `${job.assigneeName} is`} doing it${when}`, detail: "They mark it done from the job screen." }
      : { tone: "action", title: "Nobody is doing this job", detail: "Pick a member of staff, or give it to a contractor." };
  }
  if (!job.contractorId) {
    const declined = reply.action === "declined";
    return {
      tone: "action",
      title: "Pick a contractor",
      detail: declined
        ? `${typeof reply.contractor === "string" ? reply.contractor : "The last contractor"} can't do it. Choose someone else below.`
        : "Choose who should do the work. They'll be emailed the job.",
    };
  }
  if (reply.action === "done") {
    return {
      tone: "action",
      title: `To check: ${name} says the job is done`,
      detail: job.assigneeName
        ? `${job.assigneeName === "You" ? "You need" : `${job.assigneeName} needs`} to check the photos and invoice, then mark it checked.`
        : "Check the photos and invoice, then mark it checked.",
    };
  }
  if (job.status === "awaiting_approval") {
    const l = obj(meta.landlord_response);
    if (l.action === "declined") {
      return { tone: "action", title: "The landlord declined the quote", detail: "Talk to the landlord, or approve it yourself if the work is a legal duty." };
    }
    return { tone: "waiting", title: "Waiting for the landlord to approve", detail: "They've been emailed and can reply to approve. You can also approve it here." };
  }
  if (notify(meta) === false) {
    return { tone: "action", title: `${name} hasn't been emailed`, detail: "Add their email address on the Contractors page, then resend the job." };
  }
  if (job.scheduledFor) {
    return { tone: "waiting", title: `Visit booked: ${visitText(job.scheduledFor)}`, detail: `${name} will reply "done" when it's finished.` };
  }
  if (reply.action === "accepted") {
    return { tone: "action", title: `${name} accepted, but there's no visit date yet`, detail: "Ask them for a date, or set it below." };
  }
  return { tone: "waiting", title: `Waiting for ${name} to reply`, detail: "They've been emailed the job and can reply to accept or decline." };
}

function notify(meta: Record<string, unknown>): boolean | null {
  const n = obj(meta.last_contractor_notify);
  return typeof n.sent === "boolean" ? n.sent : null;
}
