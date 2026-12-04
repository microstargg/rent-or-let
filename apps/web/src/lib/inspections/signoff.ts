import { z } from "zod";
import { parseInspectionReport } from "./report";

/** Days a tenant has to comment on a report before it counts as accepted. */
export const REVIEW_DAYS = 7;

export const signatureSchema = z.object({
  id: z.string(),
  role: z.enum(["tenant", "agent", "landlord"]),
  name: z.string().min(1).max(120),
  renterId: z.string().optional(),
  /** "device": signed on the staff member's phone at the visit. "portal": signed in the tenant portal. */
  method: z.enum(["device", "portal"]),
  signedAt: z.string(),
  /** Drawn signature (private file), when signed on a phone. */
  imageUrl: z.string().optional(),
  /** Hash of the report as signed, so later edits show. */
  reportHash: z.string(),
  ip: z.string().optional(),
  userAgent: z.string().optional(),
});
export type InspectionSignature = z.infer<typeof signatureSchema>;

export const tenantCommentSchema = z.object({
  id: z.string(),
  renterId: z.string(),
  name: z.string(),
  room: z.string().optional(),
  element: z.string().optional(),
  text: z.string().min(1).max(2000),
  photoUrls: z.array(z.string()).default([]),
  createdAt: z.string(),
  decision: z.enum(["accepted", "rejected"]).nullable().default(null),
  reply: z.string().max(1000).optional(),
  decidedAt: z.string().optional(),
  decidedBy: z.string().optional(),
});
export type TenantComment = z.infer<typeof tenantCommentSchema>;

export const signoffSchema = z.object({
  signatures: z.array(signatureSchema).default([]),
  review: z
    .object({
      sentAt: z.string(),
      deadline: z.string(),
      sentTo: z.array(z.object({ renterId: z.string(), name: z.string(), email: z.string().nullable().optional() })).default([]),
      reportHash: z.string(),
    })
    .nullable()
    .default(null),
  comments: z.array(tenantCommentSchema).default([]),
  /** Tenant-damage costs sent to the tenancy's deposit return. */
  depositSentAt: z.string().optional(),
});
export type InspectionSignoff = z.infer<typeof signoffSchema>;

export function parseSignoff(meta: unknown): InspectionSignoff {
  const raw = meta && typeof meta === "object" ? (meta as Record<string, unknown>).signoff : undefined;
  const parsed = signoffSchema.safeParse(raw ?? {});
  return parsed.success ? parsed.data : signoffSchema.parse({});
}

export type SignoffStatus =
  | { kind: "not_sent" }
  | { kind: "awaiting"; deadline: Date; daysLeft: number }
  | { kind: "signed"; at: Date; names: string[] }
  | { kind: "accepted_no_reply"; deadline: Date };

/**
 * Where the tenant review stands. A tenant signature after the report was sent
 * means agreed; otherwise the report counts as accepted once the window ends.
 */
export function signoffStatus(signoff: InspectionSignoff, now = new Date()): SignoffStatus {
  const tenantSigs = signoff.signatures.filter((s) => s.role === "tenant");
  if (tenantSigs.length) {
    const last = tenantSigs.reduce((a, b) => (a.signedAt > b.signedAt ? a : b));
    return { kind: "signed", at: new Date(last.signedAt), names: tenantSigs.map((s) => s.name) };
  }
  if (!signoff.review) return { kind: "not_sent" };
  const deadline = new Date(signoff.review.deadline);
  if (deadline.getTime() <= now.getTime()) return { kind: "accepted_no_reply", deadline };
  return { kind: "awaiting", deadline, daysLeft: Math.max(1, Math.ceil((deadline.getTime() - now.getTime()) / 86_400_000)) };
}

export function signoffLabel(status: SignoffStatus): string {
  switch (status.kind) {
    case "not_sent":
      return "Not sent to tenants";
    case "awaiting":
      return `With tenants, ${status.daysLeft} day${status.daysLeft === 1 ? "" : "s"} left to comment`;
    case "signed":
      return `Signed by ${status.names.join(", ")} on ${status.at.toLocaleDateString("en-GB")}`;
    case "accepted_no_reply":
      return `Accepted: no reply by ${status.deadline.toLocaleDateString("en-GB")}`;
  }
}

/** Tenant-damage and tenant-cleaning items with a cost, as deposit deduction lines. */
export function depositLinesFromReport(meta: unknown, typeLabel: string) {
  const report = parseInspectionReport(meta);
  return report.rooms.flatMap((room) =>
    room.elements.flatMap((el) =>
      el.flag && el.flag.responsible === "tenant" && (el.flag.type === "tenant_damage" || el.flag.type === "cleaning") && el.flag.cost
        ? [
            {
              reason: `${room.name}: ${el.name}${el.flag.type === "cleaning" ? " (cleaning)" : ""}${el.notes ? ` — ${el.notes}` : ""} (${typeLabel} report)`.slice(0, 300),
              amount: Math.round(el.flag.cost * 100) / 100,
            },
          ]
        : []
    )
  );
}
