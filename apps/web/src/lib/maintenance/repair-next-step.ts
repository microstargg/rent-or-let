/** What a repair needs next, in one line, for the banner at the top of the repair page. */

export interface NextStepJob {
  status: string;
  contractorId: string | null;
  contractorName: string | null;
  scheduledFor: Date | string | null;
  meta: unknown;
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
  if (ticketStatus === "cancelled") return { tone: "done", title: "This repair was cancelled" };
  const open = jobs.filter((j) => j.status !== "completed" && j.status !== "cancelled");

  if (!jobs.length) {
    if (ticketStatus === "completed") return { tone: "done", title: "Repair finished" };
    return {
      tone: "action",
      title: "Send this to a contractor",
      detail: "Pick a contractor in the Job section. They get an email and can reply to accept, decline or say it's done.",
    };
  }
  if (!open.length) {
    return ticketStatus === "completed"
      ? { tone: "done", title: "Repair finished" }
      : { tone: "action", title: "All jobs are complete", detail: "Mark the repair completed when you're happy." };
  }

  const job = open[0];
  const meta = obj(job.meta);
  const reply = obj(meta.contractor_response);
  const name = job.contractorName ?? "The contractor";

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
      title: `${name} says the job is done`,
      detail: "Check the photos and invoice, then complete the job.",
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
