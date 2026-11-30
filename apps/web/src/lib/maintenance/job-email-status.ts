/** One-line summaries of a job's email trail, from work_orders.meta. Safe in client components. */

type Meta = Record<string, unknown> | null | undefined;

function obj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
}

function when(iso: unknown): string {
  if (typeof iso !== "string") return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", {
    timeZone: "Europe/London",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

const REASONS: Record<string, string> = {
  "no-email": "the contractor has no email address",
  "no-contractor": "no contractor is set",
};

export function jobEmailStatus(meta: Meta): { text: string; tone: "ok" | "warn" | "info" }[] {
  const m = obj(meta) ?? {};
  const out: { text: string; tone: "ok" | "warn" | "info" }[] = [];

  const notify = obj(m.last_contractor_notify);
  if (notify) {
    if (notify.sent === false) {
      const reason = typeof notify.reason === "string" ? (REASONS[notify.reason] ?? notify.reason) : "unknown error";
      out.push({ text: `Job email not sent: ${reason}`, tone: "warn" });
    } else {
      out.push({ text: `Job emailed to contractor ${when(notify.at)}`, tone: "info" });
    }
  }

  const c = obj(m.contractor_response);
  if (c) {
    const at = when(c.at);
    if (c.action === "accepted") {
      const visit = typeof c.visit_at === "string" ? `, visit ${when(c.visit_at)}` : ", no date yet";
      out.push({ text: `Contractor accepted by email ${at}${visit}`, tone: "ok" });
    } else if (c.action === "declined") {
      out.push({ text: `${typeof c.contractor === "string" ? c.contractor : "Contractor"} declined by email ${at}`, tone: "warn" });
    } else if (c.action === "done") {
      const amount = typeof c.amount === "number" ? `, invoice £${c.amount.toFixed(2)}` : "";
      out.push({ text: `Contractor says done ${at}${amount}. Check and complete`, tone: "warn" });
    }
  }

  const l = obj(m.landlord_response);
  if (l) {
    out.push({
      text: `Landlord ${l.action === "approved" ? "approved" : "declined"} ${l.via === "portal" ? "in the portal" : "by email"} ${when(l.at)}${typeof l.note === "string" && l.note ? `: "${l.note.slice(0, 80)}"` : ""}`,
      tone: l.action === "approved" ? "ok" : "warn",
    });
  }
  return out;
}
