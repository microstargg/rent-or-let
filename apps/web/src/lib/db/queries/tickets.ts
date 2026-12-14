import { eq, and, desc, count, inArray, notInArray, or, ilike, isNotNull, sql, type SQL } from "drizzle-orm";
import { db } from "../index";
import { renterOnTenancy } from "../renter-tenancy";
import { agencyEq, currentAgencyId, ensureAgency } from "../agency-scope";
import {
  tickets,
  ticketMessages,
  workOrders,
  contractors,
  properties,
  tenancies,
  renters,
  branches,
  invoices,
} from "../schema";
import { parseBranchSettings } from "@/lib/branch-settings";
import { postCompletedWorkOrderCost } from "@/lib/operations/maintenance/work-order-invoice";
import { notifyJobAssigned, notifyStaff } from "./notifications";
import { ticketStatusFromJobs } from "@/lib/maintenance/job-stage";

export const TICKET_LIST_PAGE_SIZE = 50;

export async function listTickets(branchId?: string) {
  await ensureAgency();
  const conditions: SQL[] = [agencyEq(tickets.agencyId)];
  if (branchId) conditions.push(eq(tickets.branchId, branchId));

  return db
    .select({
      ticket: tickets,
      propertyAddress: properties.displayAddress,
    })
    .from(tickets)
    .innerJoin(properties, eq(tickets.propertyId, properties.id))
    .where(and(...conditions))
    .orderBy(desc(tickets.createdAt));
}

/** Tickets on any property owned by the landlord, newest first. */
export async function listTicketsForLandlord(landlordId: string) {
  await ensureAgency();
  return db
    .select({
      ticket: tickets,
      propertyAddress: properties.displayAddress,
    })
    .from(tickets)
    .innerJoin(properties, eq(tickets.propertyId, properties.id))
    .where(and(agencyEq(tickets.agencyId), eq(properties.landlordId, landlordId)))
    .orderBy(desc(tickets.createdAt));
}

export async function searchTickets(opts: {
  branchId?: string;
  q?: string;
  status?: string;
  page?: number;
  pageSize?: number;
} = {}) {
  await ensureAgency();
  const pageSize = opts.pageSize ?? TICKET_LIST_PAGE_SIZE;
  const page = Math.max(1, opts.page ?? 1);
  const offset = (page - 1) * pageSize;
  const conditions: SQL[] = [agencyEq(tickets.agencyId)];

  if (opts.branchId) conditions.push(eq(tickets.branchId, opts.branchId));
  if (opts.status === "open") {
    conditions.push(notInArray(tickets.status, ["completed", "cancelled"]));
  } else if (opts.status === "closed") {
    conditions.push(inArray(tickets.status, ["completed", "cancelled"]));
  } else if (opts.status && opts.status !== "all") {
    conditions.push(eq(tickets.status, opts.status));
  }
  if (opts.q?.trim()) {
    const pattern = `%${opts.q.trim()}%`;
    conditions.push(
      or(
        ilike(tickets.summary, pattern),
        ilike(tickets.description, pattern),
        ilike(properties.displayAddress, pattern),
        ilike(properties.postcode, pattern)
      )!
    );
  }
  const where = and(...conditions);

  const [rows, totalRow, openRow] = await Promise.all([
    db
      .select({
        ticket: tickets,
        propertyAddress: properties.displayAddress,
        renterFirstName: renters.firstName,
        renterLastName: renters.lastName,
        // Raw names: Drizzle leaves columns unqualified inside sql`` in a select list.
        contractorName: sql<string | null>`(select c.name from work_orders w join contractors c on c.id = w.contractor_id where w.ticket_id = "tickets"."id" order by w.created_at desc limit 1)`,
      })
      .from(tickets)
      .innerJoin(properties, eq(tickets.propertyId, properties.id))
      .leftJoin(tenancies, eq(tickets.tenancyId, tenancies.id))
      .leftJoin(renters, eq(tenancies.primaryRenterId, renters.id))
      .where(where)
      .orderBy(desc(tickets.createdAt))
      .limit(pageSize)
      .offset(offset),
    db
      .select({ total: count() })
      .from(tickets)
      .innerJoin(properties, eq(tickets.propertyId, properties.id))
      .where(where),
    db
      .select({ total: count() })
      .from(tickets)
      .where(
        and(
          agencyEq(tickets.agencyId),
          ...(opts.branchId ? [eq(tickets.branchId, opts.branchId)] : []),
          notInArray(tickets.status, ["completed", "cancelled"])
        )
      ),
  ]);

  return {
    rows,
    total: totalRow[0]?.total ?? 0,
    openCount: openRow[0]?.total ?? 0,
  };
}

export async function getTicketById(id: string) {
  await ensureAgency();
  const [row] = await db
    .select({
      ticket: tickets,
      propertyAddress: properties.displayAddress,
      renterId: renters.id,
      renterFirstName: renters.firstName,
      renterLastName: renters.lastName,
      renterPhone: renters.phone,
      renterEmail: renters.email,
    })
    .from(tickets)
    .innerJoin(properties, eq(tickets.propertyId, properties.id))
    .leftJoin(tenancies, eq(tickets.tenancyId, tenancies.id))
    .leftJoin(renters, eq(tenancies.primaryRenterId, renters.id))
    .where(and(eq(tickets.id, id), agencyEq(tickets.agencyId)))
    .limit(1);
  return row ?? null;
}

export async function listTicketsForRenter(branchId: string, renterId: string) {
  await ensureAgency();
  return db
    .select({ ticket: tickets, propertyAddress: properties.displayAddress })
    .from(tickets)
    .innerJoin(properties, eq(tickets.propertyId, properties.id))
    .innerJoin(tenancies, eq(tickets.tenancyId, tenancies.id))
    .where(
      and(
        eq(tickets.branchId, branchId),
        renterOnTenancy(renterId),
        agencyEq(tickets.agencyId)
      )
    )
    .orderBy(desc(tickets.createdAt));
}

export async function getTicketForRenter(ticketId: string, branchId: string, renterId: string) {
  await ensureAgency();
  const [row] = await db
    .select({ ticket: tickets })
    .from(tickets)
    .innerJoin(tenancies, eq(tickets.tenancyId, tenancies.id))
    .where(
      and(
        eq(tickets.id, ticketId),
        eq(tickets.branchId, branchId),
        renterOnTenancy(renterId),
        agencyEq(tickets.agencyId)
      )
    )
    .limit(1);
  return row?.ticket ?? null;
}

export async function createTicket(data: {
  branchId: string;
  propertyId: string;
  tenancyId?: string | null;
  reportedByType: string;
  reportedById?: string | null;
  source: string;
  summary: string;
  description?: string | null;
  locationArea?: string | null;
  category?: string | null;
  priority?: string | null;
  isEmergency?: boolean;
}) {
  await ensureAgency();
  const [row] = await db
    .insert(tickets)
    .values({
      agencyId: currentAgencyId(),
      branchId: data.branchId,
      propertyId: data.propertyId,
      tenancyId: data.tenancyId,
      reportedByType: data.reportedByType,
      reportedById: data.reportedById,
      source: data.source,
      summary: data.summary,
      description: data.description,
      locationArea: data.locationArea,
      category: data.category,
      priority: data.priority,
      isEmergency: data.isEmergency ?? false,
      status: "open",
    })
    .returning();
  if (row?.isEmergency) {
    const [property] = await db
      .select({ address: properties.displayAddress })
      .from(properties)
      .where(eq(properties.id, row.propertyId))
      .limit(1);
    await notifyStaff(
      "everyone",
      {
        type: "emergency_ticket",
        title: `Emergency repair reported: ${row.summary}`,
        body: property?.address ?? null,
        href: `/tickets/${row.id}`,
        dedupeKey: `emergency-ticket:${row.id}`,
      },
      { instantEmail: true }
    );
  }
  return row;
}

export async function updateTicketStatus(id: string, status: string) {
  await ensureAgency();
  await db
    .update(tickets)
    .set({ status, updatedAt: new Date() })
    .where(and(eq(tickets.id, id), agencyEq(tickets.agencyId)));
}

/**
 * Keep the ticket's status in step with its jobs. Call after any job change.
 * When the ticket closes because its last job was done, the tenant is told.
 */
export async function syncTicketStatus(ticketId: string, opts: { justCompleted?: boolean } = {}) {
  await ensureAgency();
  const [ticket] = await db
    .select({ status: tickets.status })
    .from(tickets)
    .where(and(eq(tickets.id, ticketId), agencyEq(tickets.agencyId)))
    .limit(1);
  if (!ticket) return null;
  const jobs = await db
    .select({
      status: workOrders.status,
      contractorId: workOrders.contractorId,
      scheduledFor: workOrders.scheduledFor,
      meta: workOrders.meta,
    })
    .from(workOrders)
    .where(and(eq(workOrders.ticketId, ticketId), agencyEq(workOrders.agencyId)));
  const next = ticketStatusFromJobs(ticket.status, jobs, opts.justCompleted);
  if (next === ticket.status) return next;
  await updateTicketStatus(ticketId, next);
  if (next === "completed") {
    const { emailTenantFixed } = await import("@/lib/maintenance/repair-emails");
    await emailTenantFixed(ticketId).catch((err) => console.error("[tickets] tenant fixed email failed", err));
  }
  return next;
}

export async function updateTicketTriage(
  id: string,
  data: { priority?: string | null; category?: string | null; isEmergency?: boolean }
) {
  await ensureAgency();
  const [row] = await db
    .update(tickets)
    .set({
      ...(data.priority !== undefined && { priority: data.priority }),
      ...(data.category !== undefined && { category: data.category }),
      ...(data.isEmergency !== undefined && { isEmergency: data.isEmergency }),
      updatedAt: new Date(),
    })
    .where(and(eq(tickets.id, id), agencyEq(tickets.agencyId)))
    .returning();
  return row ?? null;
}

export async function listTicketMessages(ticketId: string, opts: { tenantView?: boolean } = {}) {
  await ensureAgency();
  const conditions: SQL[] = [eq(ticketMessages.ticketId, ticketId), agencyEq(ticketMessages.agencyId)];
  if (opts.tenantView) conditions.push(sql`${ticketMessages.channel} <> 'internal'`);
  return db
    .select()
    .from(ticketMessages)
    .where(and(...conditions))
    .orderBy(ticketMessages.createdAt);
}

export async function addTicketMessage(data: {
  branchId: string;
  ticketId: string;
  senderType: string;
  senderId?: string | null;
  channel?: string;
  body: string;
}) {
  await ensureAgency();
  await db.insert(ticketMessages).values({
    agencyId: currentAgencyId(),
    branchId: data.branchId,
    ticketId: data.ticketId,
    senderType: data.senderType,
    senderId: data.senderId,
    channel: data.channel ?? "portal",
    body: data.body,
  });
  await db
    .update(tickets)
    .set({ updatedAt: new Date() })
    .where(and(eq(tickets.id, data.ticketId), agencyEq(tickets.agencyId)));
}

export async function listWorkOrders(opts?: { branchId?: string; ticketId?: string }) {
  await ensureAgency();
  const conditions: SQL[] = [agencyEq(workOrders.agencyId)];
  if (opts?.ticketId) conditions.push(eq(workOrders.ticketId, opts.ticketId));
  if (opts?.branchId) conditions.push(eq(workOrders.branchId, opts.branchId));

  return db
    .select({
      workOrder: workOrders,
      contractorName: contractors.name,
      ticketSummary: tickets.summary,
      ticketPriority: tickets.priority,
      ticketEmergency: tickets.isEmergency,
      propertyAddress: properties.displayAddress,
      invoice: invoices,
    })
    .from(workOrders)
    .innerJoin(tickets, eq(workOrders.ticketId, tickets.id))
    .innerJoin(properties, eq(tickets.propertyId, properties.id))
    .leftJoin(contractors, eq(workOrders.contractorId, contractors.id))
    .leftJoin(invoices, eq(invoices.workOrderId, workOrders.id))
    .where(and(...conditions))
    .orderBy(desc(workOrders.createdAt));
}

/** One job with its contractor and where it is, for the job screen. */
export async function getWorkOrderById(id: string) {
  await ensureAgency();
  const [row] = await db
    .select({
      workOrder: workOrders,
      contractorName: contractors.name,
      contractorPhone: contractors.phone,
      contractorEmail: contractors.email,
      propertyPostcode: properties.postcode,
      invoice: invoices,
    })
    .from(workOrders)
    .innerJoin(tickets, eq(workOrders.ticketId, tickets.id))
    .innerJoin(properties, eq(tickets.propertyId, properties.id))
    .leftJoin(contractors, eq(workOrders.contractorId, contractors.id))
    .leftJoin(invoices, eq(invoices.workOrderId, workOrders.id))
    .where(and(eq(workOrders.id, id), agencyEq(workOrders.agencyId)))
    .limit(1);
  return row ?? null;
}

export async function createWorkOrder(data: {
  branchId: string;
  ticketId: string;
  contractorId?: string | null;
  assigneeStaffId?: string | null;
  scheduledFor?: Date | null;
  status?: string;
  costEstimate?: number | null;
  clientCharge?: number | null;
  /** "staff": a member of staff does the job themselves (the assignee). */
  doer?: "staff" | "contractor";
}, actorStaffId?: string | null) {
  await ensureAgency();
  const [row] = await db
    .insert(workOrders)
    .values({
      agencyId: currentAgencyId(),
      branchId: data.branchId,
      ticketId: data.ticketId,
      contractorId: data.contractorId,
      assigneeStaffId: data.assigneeStaffId ?? null,
      scheduledFor: data.scheduledFor,
      status: data.status ?? (data.contractorId ? "assigned" : "draft"),
      costEstimate: data.costEstimate != null ? String(data.costEstimate) : null,
      clientCharge: data.clientCharge != null ? String(data.clientCharge) : null,
      meta: data.doer === "staff" && !data.contractorId ? { doer: "staff" } : {},
    })
    .returning();
  if (row) await syncTicketStatus(row.ticketId);
  if (row?.assigneeStaffId) {
    await notifyJobAssigned(row.id, row.assigneeStaffId, actorStaffId);
  }
  if (row?.contractorId) {
    await notifyContractorOfJob(row).catch((err) => console.error("[maintenance] contractor email failed", err));
  }
  if (row && data.costEstimate != null) {
    // Runs the approval-limit check (and asks the landlord) the same way an edit would.
    const res = await updateWorkOrder(row.id, { costEstimate: data.costEstimate }, { notifyContractor: false });
    return res?.workOrder ?? row;
  }
  return row;
}

export async function updateWorkOrder(
  id: string,
  data: Partial<{
    contractorId: string | null;
    scheduledFor: Date | null;
    status: string;
    costEstimate: number | null;
    finalCost: number | null;
    clientCharge: number | null;
  }>,
  opts: { notifyContractor?: boolean } = {}
) {
  await ensureAgency();
  const [existing] = await db
    .select()
    .from(workOrders)
    .where(and(eq(workOrders.id, id), agencyEq(workOrders.agencyId)))
    .limit(1);
  if (!existing) return null;

  const [branch] = await db
    .select()
    .from(branches)
    .where(and(eq(branches.id, existing.branchId), agencyEq(branches.agencyId)))
    .limit(1);
  const settings = parseBranchSettings(branch?.settings);
  const threshold = settings.work_order_approval_threshold ?? 250;

  let nextStatus = data.status;
  // Picking a contractor moves a draft job on; taking them off moves it back.
  if (!nextStatus && data.contractorId && existing.status === "draft") nextStatus = "assigned";
  if (!nextStatus && data.contractorId === null && existing.status === "assigned") nextStatus = "draft";
  const estimate =
    data.costEstimate !== undefined
      ? data.costEstimate
      : existing.costEstimate != null
        ? Number(existing.costEstimate)
        : null;

  const existingMeta =
    typeof existing.meta === "object" && existing.meta
      ? (existing.meta as Record<string, unknown>)
      : {};
  let wasApproved =
    existing.status === "approved" || existingMeta.approved === true;
  // Part of a refurb the landlord approved, and still within its budget: no second approval.
  if (!wasApproved && estimate != null && estimate > threshold) {
    const { refurbCoversQuote } = await import("@/lib/refurb/projects");
    wasApproved = await refurbCoversQuote(existing.ticketId, existing.id, estimate).catch(() => false);
  }

  if (
    nextStatus === "completed" &&
    estimate != null &&
    estimate > threshold &&
    !wasApproved &&
    existing.status !== "completed"
  ) {
    nextStatus = "awaiting_approval";
  }

  if (
    data.costEstimate != null &&
    data.costEstimate > threshold &&
    (!nextStatus || nextStatus === "assigned") &&
    !wasApproved
  ) {
    nextStatus = "awaiting_approval";
  }

  const newMeta = { ...existingMeta };
  if (nextStatus === "approved") newMeta.approved = true;
  // A new contractor starts with a clean slate: the last one's answer no longer applies.
  if (data.contractorId !== undefined && data.contractorId !== existing.contractorId) {
    delete newMeta.contractor_response;
    delete newMeta.last_contractor_notify;
  }

  await db
    .update(workOrders)
    .set({
      ...(data.contractorId !== undefined && { contractorId: data.contractorId }),
      ...(data.scheduledFor !== undefined && { scheduledFor: data.scheduledFor }),
      ...(nextStatus && { status: nextStatus }),
      ...(data.costEstimate !== undefined && {
        costEstimate: data.costEstimate != null ? String(data.costEstimate) : null,
      }),
      ...(data.finalCost !== undefined && {
        finalCost: data.finalCost != null ? String(data.finalCost) : null,
      }),
      ...(data.clientCharge !== undefined && {
        clientCharge: data.clientCharge != null ? String(data.clientCharge) : null,
      }),
      meta: newMeta,
    })
    .where(and(eq(workOrders.id, id), agencyEq(workOrders.agencyId)));

  const [updated] = await db
    .select()
    .from(workOrders)
    .where(and(eq(workOrders.id, id), agencyEq(workOrders.agencyId)))
    .limit(1);

  // Notify contractor on assign
  const contractorId = data.contractorId !== undefined ? data.contractorId : existing.contractorId;
  if (
    opts.notifyContractor !== false &&
    contractorId &&
    (data.contractorId || data.scheduledFor || data.status === "assigned")
  ) {
    const kind = data.contractorId && data.contractorId !== existing.contractorId ? "new" : "updated";
    await notifyContractorOfJob(updated!, kind).catch((err) =>
      console.error("[maintenance] contractor email failed", err)
    );
  }

  if (updated?.status === "awaiting_approval" && existing.status !== "awaiting_approval") {
    await askLandlordToApprove(updated.id);
  }

  // Invoice and landlord charge only when the job is actually completed
  if (updated?.status === "completed" && existing.status !== "completed") {
    await postCompletedWorkOrderCost(updated);
  }
  if (updated) {
    await syncTicketStatus(updated.ticketId, {
      justCompleted: updated.status === "completed" && existing.status !== "completed",
    });
  }

  return { workOrder: updated, blockedForApproval: nextStatus === "awaiting_approval" };
}

async function notifyContractorOfJob(wo: typeof workOrders.$inferSelect, kind: "new" | "updated" = "new") {
  if (!wo.contractorId) return { sent: false, reason: "no-contractor" as const };
  const { emailContractorJob } = await import("@/lib/maintenance/repair-emails");
  const result = await emailContractorJob(wo.id, { kind });
  await db
    .update(workOrders)
    .set({
      meta: {
        ...(typeof wo.meta === "object" && wo.meta ? wo.meta : {}),
        last_contractor_notify: {
          at: new Date().toISOString(),
          sent: result.sent,
          ...(result.sent ? {} : { reason: result.reason }),
        },
      },
    })
    .where(and(eq(workOrders.id, wo.id), agencyEq(workOrders.agencyId)));
  return result;
}

async function askLandlordToApprove(workOrderId: string) {
  try {
    const { emailLandlordApproval } = await import("@/lib/maintenance/repair-emails");
    const result = await emailLandlordApproval(workOrderId);
    if (!result.sent) console.log("[maintenance] landlord approval email not sent:", result.reason);
  } catch (err) {
    console.error("[maintenance] landlord approval email failed", err);
  }
}

export async function approveWorkOrder(id: string) {
  await ensureAgency();
  return updateWorkOrder(id, { status: "approved" });
}

export async function completeWorkOrder(id: string, finalCost: number, clientCharge?: number | null) {
  await ensureAgency();
  return updateWorkOrder(id, {
    status: "completed",
    finalCost,
    ...(clientCharge !== undefined && { clientCharge }),
  });
}

export async function attachDocumentToTicket(data: {
  id?: string;
  branchId: string;
  ticketId: string;
  url: string;
  filename?: string;
  kind?: string;
  meta?: Record<string, unknown>;
}) {
  await ensureAgency();
  const { createDocument } = await import("./compliance");
  return createDocument({
    id: data.id,
    branchId: data.branchId,
    entityType: "ticket",
    entityId: data.ticketId,
    kind: data.kind ?? "photo",
    url: data.url,
    filename: data.filename,
    meta: data.meta,
  });
}


export async function listContractors(branchId: string) {
  await ensureAgency();
  return db
    .select()
    .from(contractors)
    .where(and(eq(contractors.branchId, branchId), agencyEq(contractors.agencyId)))
    .orderBy(contractors.name);
}

export async function createContractor(data: {
  branchId: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  trade?: string | null;
  notes?: string | null;
  accreditations?: Record<string, unknown>;
}) {
  await ensureAgency();
  const [row] = await db
    .insert(contractors)
    .values({
      agencyId: currentAgencyId(),
      ...data,
    })
    .returning();
  return row;
}

export async function updateContractor(
  id: string,
  data: Partial<{
    name: string;
    email: string | null;
    phone: string | null;
    trade: string | null;
    notes: string | null;
    accreditations: Record<string, unknown>;
  }>
) {
  await ensureAgency();
  const [row] = await db
    .update(contractors)
    .set(data)
    .where(and(eq(contractors.id, id), agencyEq(contractors.agencyId)))
    .returning();
  return row ?? null;
}

export async function deleteContractor(id: string) {
  await ensureAgency();
  await db
    .delete(contractors)
    .where(and(eq(contractors.id, id), agencyEq(contractors.agencyId)));
}

export async function countOpenTickets(branchId: string) {
  await ensureAgency();
  const [r] = await db
    .select({ value: count() })
    .from(tickets)
    .where(
      and(
        eq(tickets.branchId, branchId),
        agencyEq(tickets.agencyId),
        notInArray(tickets.status, ["completed", "cancelled"])
      )
    );
  return r?.value ?? 0;
}

export async function findBranchByMaintenanceToken(token: string) {
  await ensureAgency();
  const allBranches = await db
    .select()
    .from(branches)
    .where(agencyEq(branches.agencyId));
  for (const branch of allBranches) {
    const settings = parseBranchSettings(branch.settings);
    if (settings.maintenance_inbox_token === token) {
      return branch;
    }
  }
  return null;
}

export async function setTicketHazard(id: string, hazard: Record<string, unknown> | null) {
  await ensureAgency();
  const [row] = await db
    .update(tickets)
    .set({ hazard, updatedAt: new Date() })
    .where(and(eq(tickets.id, id), agencyEq(tickets.agencyId)))
    .returning();
  return row ?? null;
}

/** Open tickets on a hazard clock: damp and mould, or any ticket with a clock started. */
export async function listOpenHazardTickets(branchId: string) {
  await ensureAgency();
  return db
    .select({ ticket: tickets, propertyAddress: properties.displayAddress })
    .from(tickets)
    .innerJoin(properties, eq(tickets.propertyId, properties.id))
    .where(
      and(
        eq(tickets.branchId, branchId),
        agencyEq(tickets.agencyId),
        notInArray(tickets.status, ["completed", "cancelled"]),
        or(eq(tickets.category, "damp_mould"), isNotNull(tickets.hazard))
      )
    );
}
