import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { agencyEq, ensureAgency } from "@/lib/db/agency-scope";
import { contractors, documents, properties, tickets, workOrders } from "@/lib/db/schema";
import { approveWorkOrder } from "@/lib/db/queries/tickets";
import { notify, notifyStaff, type NotificationInput } from "@/lib/db/queries/notifications";
import { latestWorkOrderAssignee } from "@/lib/maintenance/repair-emails";

export async function mergeWorkOrderMeta(id: string, patch: Record<string, unknown>) {
  await ensureAgency();
  const [wo] = await db
    .select({ meta: workOrders.meta })
    .from(workOrders)
    .where(and(eq(workOrders.id, id), agencyEq(workOrders.agencyId)))
    .limit(1);
  const meta = typeof wo?.meta === "object" && wo.meta ? (wo.meta as Record<string, unknown>) : {};
  await db
    .update(workOrders)
    .set({ meta: { ...meta, ...patch } })
    .where(and(eq(workOrders.id, id), agencyEq(workOrders.agencyId)));
}

/** Tell whoever owns the job; with no owner, the admins. */
export async function tellStaff(ticketId: string, n: NotificationInput) {
  const owner = await latestWorkOrderAssignee(ticketId);
  if (owner) await notify([owner], n, { instantEmail: true });
  else await notifyStaff("admins", n, { instantEmail: true });
}

export interface PendingQuote {
  workOrderId: string;
  ticketId: string;
  summary: string;
  description: string | null;
  propertyAddress: string;
  contractorName: string | null;
  estimate: number | null;
  scheduledFor: Date | null;
  reportedAt: Date;
  photos: string[];
  files: { url: string; filename: string | null; kind: string }[];
}

/** Jobs on this landlord's properties that are waiting for their yes or no. */
export async function listQuotesAwaitingLandlord(landlordId: string): Promise<PendingQuote[]> {
  await ensureAgency();
  const rows = await db
    .select({
      wo: workOrders,
      ticket: tickets,
      propertyAddress: properties.displayAddress,
      contractorName: contractors.name,
    })
    .from(workOrders)
    .innerJoin(tickets, eq(workOrders.ticketId, tickets.id))
    .innerJoin(properties, eq(tickets.propertyId, properties.id))
    .leftJoin(contractors, eq(workOrders.contractorId, contractors.id))
    .where(
      and(
        agencyEq(workOrders.agencyId),
        eq(properties.landlordId, landlordId),
        eq(workOrders.status, "awaiting_approval")
      )
    )
    .orderBy(desc(workOrders.createdAt));
  if (!rows.length) return [];
  const docs = await db
    .select({ entityId: documents.entityId, url: documents.url, filename: documents.filename, kind: documents.kind })
    .from(documents)
    .where(
      and(
        agencyEq(documents.agencyId),
        eq(documents.entityType, "ticket"),
        inArray(
          documents.entityId,
          rows.map((r) => r.ticket.id)
        )
      )
    );
  return rows.map((r) => {
    const mine = docs.filter((d) => d.entityId === r.ticket.id && d.url && !d.url.startsWith("#"));
    return {
      workOrderId: r.wo.id,
      ticketId: r.ticket.id,
      summary: r.ticket.summary,
      description: r.ticket.description,
      propertyAddress: r.propertyAddress,
      contractorName: r.contractorName,
      estimate: r.wo.costEstimate != null ? Number(r.wo.costEstimate) : null,
      scheduledFor: r.wo.scheduledFor,
      reportedAt: r.ticket.createdAt,
      photos: mine.filter((d) => d.kind === "photo").map((d) => d.url!),
      files: mine
        .filter((d) => d.kind !== "photo")
        .map((d) => ({ url: d.url!, filename: d.filename, kind: d.kind })),
    };
  });
}

/**
 * The landlord said yes or no in their portal. Only their own properties, and
 * only while the job is still waiting, so a double click or a stale page is harmless.
 */
export async function decideOnQuoteInPortal(input: {
  workOrderId: string;
  landlordId: string;
  landlordName: string;
  action: "approved" | "declined";
  note?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  await ensureAgency();
  const [row] = await db
    .select({ wo: workOrders, ticket: tickets, address: properties.displayAddress })
    .from(workOrders)
    .innerJoin(tickets, eq(workOrders.ticketId, tickets.id))
    .innerJoin(properties, eq(tickets.propertyId, properties.id))
    .where(
      and(
        eq(workOrders.id, input.workOrderId),
        agencyEq(workOrders.agencyId),
        eq(properties.landlordId, input.landlordId)
      )
    )
    .limit(1);
  if (!row) return { ok: false, error: "We couldn't find that job." };
  if (row.wo.status !== "awaiting_approval") {
    return { ok: false, error: "This job isn't waiting for your approval any more." };
  }
  const note = input.note?.trim().slice(0, 1000) || null;
  const at = new Date().toISOString();
  if (input.action === "approved") await approveWorkOrder(row.wo.id);
  await mergeWorkOrderMeta(row.wo.id, {
    landlord_response: { action: input.action, at, via: "portal", by: input.landlordName, ...(note ? { note } : {}) },
  });
  await tellStaff(row.ticket.id, {
    type: "landlord_decision",
    title: `Landlord ${input.action === "approved" ? "approved" : "declined"}: ${row.ticket.summary}`,
    body: `${row.address}${input.action === "approved" ? ". The job can go ahead." : note ? `: "${note.slice(0, 120)}"` : "."} (in the landlord portal)`,
    href: `/tickets/${row.ticket.id}`,
    dedupeKey: `landlord-decision:${row.wo.id}:${input.action}`,
  });
  return { ok: true };
}
