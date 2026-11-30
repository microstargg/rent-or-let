import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getTenant } from "@repo/config/server";
import { db } from "@/lib/db";
import { agencyEq, currentAgencyId, ensureAgency } from "@/lib/db/agency-scope";
import { landlordLedgerEntries, landlords, properties, refurbProjects, tickets, workOrders } from "@/lib/db/schema";
import { insertLandlordLedgerEntry } from "@/lib/db/queries/landlord-finance";
import { createTicket } from "@/lib/db/queries/tickets";
import { notifyStaff } from "@/lib/db/queries/notifications";
import { logActivity, type Actor } from "@/lib/db/queries/activity";
import { logEmail } from "@/lib/db/queries/email";
import { sendEmail } from "@/lib/email/send";
import { renderRepairEmail } from "@/lib/email/repair-email-template";
import { getAppUrl } from "@/lib/app-url";
import {
  ADVANCE,
  ADVANCE_ENTRY_TYPES,
  RECOVERY,
  describeUpfront,
  owedToAgencyFrom,
  parseUpfrontTerms,
  recoveryAmount,
  type UpfrontTerms,
  FUND_ENTRY_TYPES,
  FUND_IN,
  FUND_OUT,
  fundBalanceFrom,
  fundCover,
  holdBackAmount,
  parseFundRule,
  projectSpend,
  type RefurbFundRule,
} from "./fund-rules";

export type RefurbStatus = "planning" | "awaiting_landlord" | "approved" | "declined" | "done" | "cancelled";

export interface LandlordDecision {
  action: "approved" | "declined";
  at: string;
  via: "portal" | "staff";
  by: string;
  note?: string | null;
  /** The up-front payment terms shown to the landlord when they agreed. */
  upfront?: UpfrontTerms | null;
}

function money(n: number): string {
  return `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ---------- Fund ----------

async function propertyRow(propertyId: string) {
  await ensureAgency();
  const [p] = await db
    .select()
    .from(properties)
    .where(and(eq(properties.id, propertyId), agencyEq(properties.agencyId)))
    .limit(1);
  return p ?? null;
}

function metaOf(p: { metadata: unknown }): Record<string, unknown> {
  return p.metadata && typeof p.metadata === "object" ? (p.metadata as Record<string, unknown>) : {};
}

export function fundRuleOf(p: { metadata: unknown }): RefurbFundRule | null {
  return parseFundRule(metaOf(p).refurb_fund);
}

export async function getFundBalance(propertyId: string): Promise<number> {
  await ensureAgency();
  const rows = await db
    .select({ entryType: landlordLedgerEntries.entryType, amount: landlordLedgerEntries.amount })
    .from(landlordLedgerEntries)
    .where(
      and(
        agencyEq(landlordLedgerEntries.agencyId),
        eq(landlordLedgerEntries.propertyId, propertyId),
        inArray(landlordLedgerEntries.entryType, [...FUND_ENTRY_TYPES])
      )
    );
  return fundBalanceFrom(rows);
}

/** Fund balances for many homes at once (landlord portal). */
export async function getFundBalances(propertyIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!propertyIds.length) return out;
  await ensureAgency();
  const rows = await db
    .select({
      propertyId: landlordLedgerEntries.propertyId,
      total: sql<string>`coalesce(sum(-${landlordLedgerEntries.amount}), 0)`,
    })
    .from(landlordLedgerEntries)
    .where(
      and(
        agencyEq(landlordLedgerEntries.agencyId),
        inArray(landlordLedgerEntries.propertyId, propertyIds),
        inArray(landlordLedgerEntries.entryType, [...FUND_ENTRY_TYPES])
      )
    )
    .groupBy(landlordLedgerEntries.propertyId);
  for (const r of rows) if (r.propertyId) out.set(r.propertyId, Math.round(Number(r.total) * 100) / 100);
  return out;
}

export async function setFundRule(actor: Actor | null, propertyId: string, rule: RefurbFundRule | null) {
  const p = await propertyRow(propertyId);
  if (!p) return null;
  const meta = { ...metaOf(p) };
  if (rule) meta.refurb_fund = rule;
  else delete meta.refurb_fund;
  await db
    .update(properties)
    .set({ metadata: meta, updatedAt: new Date() })
    .where(and(eq(properties.id, propertyId), agencyEq(properties.agencyId)));
  await logActivity(actor, {
    entityType: "property",
    entityId: p.id,
    propertyId: p.id,
    branchId: p.branchId,
    action: "refurb_fund_rule",
    summary: rule ? "Refurb fund hold-back changed" : "Refurb fund hold-back stopped",
    meta: { rule },
  }).catch(() => null);
  return rule;
}

/**
 * Called after rent is posted to the landlord: hold back this home's share.
 * Skipped when the home has no rule or the fund has reached its target.
 */
export async function holdBackForRefurbFund(data: {
  branchId: string;
  landlordId: string;
  propertyId: string | null | undefined;
  tenancyId?: string | null;
  rentAmount: number;
  paymentId?: string | null;
  occurredAt?: Date;
}): Promise<number> {
  if (!data.propertyId) return 0;
  const p = await propertyRow(data.propertyId);
  if (!p || p.landlordId !== data.landlordId) return 0;
  const rule = fundRuleOf(p);
  if (!rule) return 0;
  const amount = holdBackAmount(rule, data.rentAmount, await getFundBalance(p.id));
  if (amount <= 0) return 0;
  await insertLandlordLedgerEntry({
    branchId: data.branchId,
    landlordId: data.landlordId,
    propertyId: p.id,
    tenancyId: data.tenancyId,
    entryType: FUND_IN,
    amount: -amount,
    paymentId: data.paymentId,
    memo: "Held for refurb fund",
    occurredAt: data.occurredAt,
  });
  return amount;
}

/** Staff move money in (from the landlord's balance) or release it back to the landlord. */
export async function moveFund(
  actor: Actor | null,
  propertyId: string,
  direction: "in" | "out",
  amount: number,
  memo?: string | null
): Promise<{ ok: true; balance: number } | { ok: false; error: string }> {
  const p = await propertyRow(propertyId);
  if (!p) return { ok: false, error: "Property not found" };
  if (!p.landlordId) return { ok: false, error: "This home has no landlord." };
  const value = Math.round(amount * 100) / 100;
  if (!(value > 0)) return { ok: false, error: "Enter an amount." };
  const balance = await getFundBalance(p.id);
  if (direction === "out" && value > balance) return { ok: false, error: `The fund only holds ${money(balance)}.` };
  await insertLandlordLedgerEntry({
    branchId: p.branchId,
    landlordId: p.landlordId,
    propertyId: p.id,
    entryType: direction === "in" ? FUND_IN : FUND_OUT,
    amount: direction === "in" ? -value : value,
    memo: memo?.trim() || (direction === "in" ? "Moved into refurb fund" : "Released from refurb fund"),
  });
  await logActivity(actor, {
    entityType: "property",
    entityId: p.id,
    propertyId: p.id,
    branchId: p.branchId,
    action: direction === "in" ? "refurb_fund_in" : "refurb_fund_out",
    summary: direction === "in" ? `${money(value)} moved into the refurb fund` : `${money(value)} released from the refurb fund`,
  }).catch(() => null);
  return { ok: true, balance: Math.round((balance + (direction === "in" ? value : -value)) * 100) / 100 };
}

/**
 * When a job on a project that pays from the fund is charged to the landlord,
 * move the same amount (as far as the fund goes) back to their balance, so the
 * fund pays and the rest comes from rent as usual.
 */
export async function coverJobFromFund(data: {
  ticketRefurbProjectId: string | null;
  branchId: string;
  landlordId: string;
  propertyId: string;
  workOrderId: string;
  amount: number;
  summary: string;
  occurredAt?: Date;
}): Promise<number> {
  if (!data.ticketRefurbProjectId) return 0;
  await ensureAgency();
  const [project] = await db
    .select({ payFromFund: refurbProjects.payFromFund, title: refurbProjects.title, status: refurbProjects.status, meta: refurbProjects.meta })
    .from(refurbProjects)
    .where(and(eq(refurbProjects.id, data.ticketRefurbProjectId), agencyEq(refurbProjects.agencyId)))
    .limit(1);
  if (!project) return 0;
  const cover = project.payFromFund ? fundCover(data.amount, await getFundBalance(data.propertyId)) : 0;
  // Agency pays the rest up front, but only once the landlord has agreed to these terms.
  const upfront = parseUpfrontTerms(((project.meta ?? {}) as Record<string, unknown>).upfront);
  const agreed = project.status === "approved" || project.status === "done";
  const advance = upfront && agreed ? Math.round((data.amount - cover) * 100) / 100 : 0;
  if (advance > 0) {
    await insertLandlordLedgerEntry({
      branchId: data.branchId,
      landlordId: data.landlordId,
      propertyId: data.propertyId,
      entryType: ADVANCE,
      amount: advance,
      workOrderId: data.workOrderId,
      memo: `Paid up front by the agency: ${data.summary}`.slice(0, 200),
      meta: { refurb_project_id: data.ticketRefurbProjectId },
      occurredAt: data.occurredAt,
    });
  }
  if (cover <= 0) return 0;
  await insertLandlordLedgerEntry({
    branchId: data.branchId,
    landlordId: data.landlordId,
    propertyId: data.propertyId,
    entryType: FUND_OUT,
    amount: cover,
    workOrderId: data.workOrderId,
    memo: `Paid from refurb fund: ${data.summary}`.slice(0, 200),
    meta: { refurb_project_id: data.ticketRefurbProjectId },
    occurredAt: data.occurredAt,
  });
  return cover;
}

// ---------- Projects ----------

export interface ProjectView {
  id: string;
  title: string;
  scope: string | null;
  budget: number | null;
  status: RefurbStatus;
  payFromFund: boolean;
  upfront: UpfrontTerms | null;
  /** Paid up front by the agency for this project, and what's still owed back. */
  advanced: number;
  owed: number;
  targetDate: string | null;
  decision: LandlordDecision | null;
  sentAt: string | null;
  quoted: number;
  spent: number;
  jobs: { ticketId: string; summary: string; status: string }[];
  createdAt: string;
}

export async function listProjectsForProperty(propertyId: string): Promise<ProjectView[]> {
  await ensureAgency();
  const rows = await db
    .select()
    .from(refurbProjects)
    .where(and(eq(refurbProjects.propertyId, propertyId), agencyEq(refurbProjects.agencyId)))
    .orderBy(desc(refurbProjects.createdAt));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const jobRows = await db
    .select({
      ticketId: tickets.id,
      projectId: tickets.refurbProjectId,
      summary: tickets.summary,
      ticketStatus: tickets.status,
      wo: {
        status: workOrders.status,
        costEstimate: workOrders.costEstimate,
        finalCost: workOrders.finalCost,
        clientCharge: workOrders.clientCharge,
      },
    })
    .from(tickets)
    .leftJoin(workOrders, eq(workOrders.ticketId, tickets.id))
    .where(and(agencyEq(tickets.agencyId), inArray(tickets.refurbProjectId, ids)))
    .orderBy(asc(tickets.createdAt));
  const advances = await advanceTotalsByProject(ids);
  return rows.map((r) => {
    const mine = jobRows.filter((j) => j.projectId === r.id);
    const tickets = new Map<string, { ticketId: string; summary: string; status: string }>();
    for (const j of mine) tickets.set(j.ticketId, { ticketId: j.ticketId, summary: j.summary, status: j.ticketStatus });
    const { quoted, spent } = projectSpend(mine.flatMap((j) => (j.wo?.status ? [j.wo as Parameters<typeof projectSpend>[0][number]] : [])));
    const meta = (r.meta ?? {}) as Record<string, unknown>;
    return {
      id: r.id,
      title: r.title,
      scope: r.scope,
      budget: r.budget != null ? Number(r.budget) : null,
      status: r.status as RefurbStatus,
      payFromFund: r.payFromFund,
      upfront: parseUpfrontTerms(meta.upfront),
      advanced: advances.get(r.id)?.advanced ?? 0,
      owed: advances.get(r.id)?.owed ?? 0,
      targetDate: r.targetDate,
      decision: (r.landlordDecision as LandlordDecision | null) ?? null,
      sentAt: typeof meta.sent_at === "string" ? meta.sent_at : null,
      quoted,
      spent,
      jobs: [...tickets.values()],
      createdAt: r.createdAt.toISOString(),
    };
  });
}

async function getProject(id: string) {
  await ensureAgency();
  const [row] = await db
    .select({ project: refurbProjects, property: properties })
    .from(refurbProjects)
    .innerJoin(properties, eq(refurbProjects.propertyId, properties.id))
    .where(and(eq(refurbProjects.id, id), agencyEq(refurbProjects.agencyId)))
    .limit(1);
  return row ?? null;
}

export async function createProject(
  actor: Actor | null,
  propertyId: string,
  input: {
    title: string;
    scope?: string | null;
    budget?: number | null;
    targetDate?: string | null;
    payFromFund?: boolean;
    upfront?: UpfrontTerms | null;
  }
) {
  const p = await propertyRow(propertyId);
  if (!p) return null;
  const [row] = await db
    .insert(refurbProjects)
    .values({
      agencyId: currentAgencyId(),
      branchId: p.branchId,
      propertyId,
      title: input.title,
      scope: input.scope ?? null,
      budget: input.budget != null ? String(input.budget) : null,
      targetDate: input.targetDate ?? null,
      payFromFund: input.payFromFund ?? false,
      meta: input.upfront ? { upfront: input.upfront } : {},
    })
    .returning();
  await logActivity(actor, {
    entityType: "property",
    entityId: p.id,
    propertyId: p.id,
    branchId: p.branchId,
    action: "refurb_created",
    summary: `Refurb project started: ${input.title}`,
  }).catch(() => null);
  return row;
}

export async function updateProject(
  id: string,
  patch: Partial<{
    title: string;
    scope: string | null;
    budget: number | null;
    targetDate: string | null;
    payFromFund: boolean;
    upfront: UpfrontTerms | null;
    status: RefurbStatus;
  }>
) {
  const row = await getProject(id);
  if (!row) return null;
  const meta = (row.project.meta ?? {}) as Record<string, unknown>;
  const changesTerms =
    patch.upfront !== undefined && JSON.stringify(parseUpfrontTerms(meta.upfront)) !== JSON.stringify(patch.upfront);
  const changesScope =
    changesTerms ||
    (patch.scope !== undefined && patch.scope !== row.project.scope) ||
    (patch.budget !== undefined && String(patch.budget ?? "") !== String(row.project.budget != null ? Number(row.project.budget) : ""));
  // A new scope or budget after the landlord said yes needs a fresh yes.
  const resetApproval = changesScope && (row.project.status === "approved" || row.project.status === "awaiting_landlord");
  await db
    .update(refurbProjects)
    .set({
      ...(patch.title !== undefined && { title: patch.title }),
      ...(patch.scope !== undefined && { scope: patch.scope }),
      ...(patch.budget !== undefined && { budget: patch.budget != null ? String(patch.budget) : null }),
      ...(patch.targetDate !== undefined && { targetDate: patch.targetDate }),
      ...(patch.payFromFund !== undefined && { payFromFund: patch.payFromFund }),
      ...(patch.upfront !== undefined && { meta: { ...meta, upfront: patch.upfront } }),
      ...(patch.status !== undefined && { status: patch.status, completedAt: patch.status === "done" ? new Date() : null }),
      ...(resetApproval && patch.status === undefined && { status: "planning", landlordDecision: null }),
      updatedAt: new Date(),
    })
    .where(and(eq(refurbProjects.id, id), agencyEq(refurbProjects.agencyId)));
  return { resetApproval };
}

export async function deleteProject(id: string) {
  const row = await getProject(id);
  if (!row) return false;
  await db
    .update(tickets)
    .set({ refurbProjectId: null })
    .where(and(eq(tickets.refurbProjectId, id), agencyEq(tickets.agencyId)));
  await db.delete(refurbProjects).where(and(eq(refurbProjects.id, id), agencyEq(refurbProjects.agencyId)));
  return true;
}

/** Create a repair for one part of the project, ready to pick a contractor on. */
export async function addProjectJob(actor: Actor | null, projectId: string, summary: string, description?: string | null) {
  const row = await getProject(projectId);
  if (!row) return null;
  const t = await createTicket({
    branchId: row.project.branchId,
    propertyId: row.project.propertyId,
    reportedByType: "staff",
    source: "staff",
    summary,
    description: description ?? `Part of refurb: ${row.project.title}`,
    category: "refurb",
    priority: "low",
  });
  if (!t) return null;
  await db
    .update(tickets)
    .set({ refurbProjectId: projectId })
    .where(and(eq(tickets.id, t.id), agencyEq(tickets.agencyId)));
  await logActivity(actor, {
    entityType: "ticket",
    entityId: t.id,
    propertyId: row.project.propertyId,
    branchId: row.project.branchId,
    action: "refurb_job_added",
    summary: `${summary} added to refurb: ${row.project.title}`,
  }).catch(() => null);
  return t;
}

/** Email the landlord the plan and ask them to approve it in their portal. */
export async function sendProjectToLandlord(
  actor: Actor | null,
  projectId: string
): Promise<{ ok: true; emailed: boolean } | { ok: false; error: string }> {
  const row = await getProject(projectId);
  if (!row) return { ok: false, error: "Project not found" };
  if (!row.property.landlordId) return { ok: false, error: "This home has no landlord." };
  const [landlord] = await db
    .select()
    .from(landlords)
    .where(and(eq(landlords.id, row.property.landlordId), agencyEq(landlords.agencyId)))
    .limit(1);
  if (!landlord) return { ok: false, error: "Landlord not found" };

  const meta = (row.project.meta ?? {}) as Record<string, unknown>;
  await db
    .update(refurbProjects)
    .set({
      status: "awaiting_landlord",
      landlordDecision: null,
      meta: { ...meta, sent_at: new Date().toISOString() },
      updatedAt: new Date(),
    })
    .where(and(eq(refurbProjects.id, projectId), agencyEq(refurbProjects.agencyId)));

  let emailed = false;
  if (landlord.email) {
    const p = row.project;
    const fund = p.payFromFund ? await getFundBalance(p.propertyId) : 0;
    const upfront = parseUpfrontTerms(meta.upfront);
    const agencyName = getTenant().name;
    const subject = `Please approve: ${p.title} at ${row.property.displayAddress}`;
    const details = [
      { label: "Home", value: row.property.displayAddress },
      ...(p.budget != null ? [{ label: "Budget", value: money(Number(p.budget)) }] : []),
      ...(p.targetDate ? [{ label: "Aim to finish by", value: new Date(`${p.targetDate}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) }] : []),
      ...(p.payFromFund ? [{ label: "Paid from", value: `Your refurb fund first (${money(fund)} held now), then your rent` }] : []),
      ...(upfront ? [{ label: "Paying for it", value: describeUpfront(upfront) }] : []),
    ];
    const { html, text } = renderRepairEmail({
      agencyName,
      heading: "Planned work for your approval",
      paragraphs: [
        `Hello ${landlord.firstName},`,
        `We'd like to carry out this work at ${row.property.displayAddress}.`,
        ...(p.scope ? [p.scope] : []),
        "Please approve or decline it in your landlord portal. Nothing is booked until you approve.",
      ],
      details,
      buttons: [{ label: "Review and approve", href: `${getAppUrl()}/landlord-portal#refurbs` }],
      footnote: "Reply to this email if you have any questions.",
    });
    const result = await sendEmail({ to: landlord.email, subject, html, text });
    emailed = result.ok;
    await logEmail({
      branchId: p.branchId,
      direction: "out",
      status: result.ok ? "sent" : "failed",
      partyType: "landlord",
      partyId: landlord.id,
      toEmail: landlord.email,
      subject,
      bodyText: text,
      propertyId: p.propertyId,
      providerId: result.ok ? result.id ?? null : null,
      error: result.ok ? null : result.error,
      meta: { kind: "refurb_approval", refurb_project_id: p.id },
    }).catch(() => null);
  }
  await logActivity(actor, {
    entityType: "property",
    entityId: row.property.id,
    propertyId: row.property.id,
    branchId: row.property.branchId,
    action: "refurb_sent",
    summary: `Refurb sent to the landlord for approval: ${row.project.title}${emailed ? "" : " (not emailed)"}`,
  }).catch(() => null);
  return { ok: true, emailed };
}

async function recordDecision(projectId: string, decision: LandlordDecision) {
  // Keep the exact up-front terms the landlord said yes to, as the record of their agreement.
  if (decision.action === "approved") {
    const row = await getProject(projectId);
    const terms = parseUpfrontTerms(((row?.project.meta ?? {}) as Record<string, unknown>).upfront);
    if (terms) decision = { ...decision, upfront: terms };
  }
  await db
    .update(refurbProjects)
    .set({ status: decision.action, landlordDecision: decision, updatedAt: new Date() })
    .where(and(eq(refurbProjects.id, projectId), agencyEq(refurbProjects.agencyId)));
}

/** Staff record a yes or no the landlord gave by phone or email. */
export async function recordDecisionByStaff(
  actor: Actor | null,
  projectId: string,
  action: "approved" | "declined",
  note?: string | null
) {
  const row = await getProject(projectId);
  if (!row) return false;
  await recordDecision(projectId, {
    action,
    at: new Date().toISOString(),
    via: "staff",
    by: actor?.name ?? "Staff",
    note: note?.trim().slice(0, 1000) || null,
  });
  await logActivity(actor, {
    entityType: "property",
    entityId: row.property.id,
    propertyId: row.property.id,
    branchId: row.property.branchId,
    action: "refurb_decision",
    summary: `Landlord ${action} refurb (recorded by staff): ${row.project.title}`,
  }).catch(() => null);
  return true;
}

export async function listProjectsAwaitingLandlord(landlordId: string) {
  await ensureAgency();
  const rows = await db
    .select({ project: refurbProjects, address: properties.displayAddress })
    .from(refurbProjects)
    .innerJoin(properties, eq(refurbProjects.propertyId, properties.id))
    .where(
      and(
        agencyEq(refurbProjects.agencyId),
        eq(properties.landlordId, landlordId),
        eq(refurbProjects.status, "awaiting_landlord")
      )
    )
    .orderBy(asc(refurbProjects.createdAt));
  const balances = await getFundBalances([...new Set(rows.map((r) => r.project.propertyId))]);
  return rows.map(({ project: p, address }) => ({
    id: p.id,
    title: p.title,
    scope: p.scope,
    budget: p.budget != null ? Number(p.budget) : null,
    targetDate: p.targetDate,
    payFromFund: p.payFromFund,
    fundBalance: balances.get(p.propertyId) ?? 0,
    upfront: parseUpfrontTerms(((p.meta ?? {}) as Record<string, unknown>).upfront),
    address,
  }));
}

export async function decideOnProjectInPortal(input: {
  projectId: string;
  landlordId: string;
  landlordName: string;
  action: "approved" | "declined";
  note?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const row = await getProject(input.projectId);
  if (!row || row.property.landlordId !== input.landlordId) return { ok: false, error: "We couldn't find that plan." };
  if (row.project.status !== "awaiting_landlord") return { ok: false, error: "This plan isn't waiting for your approval any more." };
  const note = input.note?.trim().slice(0, 1000) || null;
  await recordDecision(row.project.id, {
    action: input.action,
    at: new Date().toISOString(),
    via: "portal",
    by: input.landlordName,
    note,
  });
  await notifyStaff("everyone", {
    type: "landlord_decision",
    title: `Landlord ${input.action} refurb: ${row.project.title}`,
    body: `${row.property.displayAddress}${note ? `: "${note.slice(0, 120)}"` : ""} (in the landlord portal)`,
    href: `/properties/${row.property.id}?tab=repairs`,
    dedupeKey: `refurb-decision:${row.project.id}:${input.action}:${Date.now()}`,
  });
  await logActivity(null, {
    entityType: "property",
    entityId: row.property.id,
    propertyId: row.property.id,
    branchId: row.property.branchId,
    action: "refurb_decision",
    summary: `Landlord ${input.action} refurb in the portal: ${row.project.title}`,
  }).catch(() => null);
  return { ok: true };
}

/** The fund for one home: how it fills and what it holds. */
export async function getFundSummary(propertyId: string): Promise<{ rule: RefurbFundRule | null; balance: number; hasLandlord: boolean }> {
  const p = await propertyRow(propertyId);
  if (!p) return { rule: null, balance: 0, hasLandlord: false };
  return { rule: fundRuleOf(p), balance: await getFundBalance(p.id), hasLandlord: Boolean(p.landlordId) };
}

/**
 * A quote on a job that's part of a refurb the landlord already approved doesn't
 * need a second yes, as long as the project stays within its budget.
 */
export async function refurbCoversQuote(ticketId: string, workOrderId: string, estimate: number): Promise<boolean> {
  await ensureAgency();
  const [t] = await db
    .select({ projectId: tickets.refurbProjectId })
    .from(tickets)
    .where(and(eq(tickets.id, ticketId), agencyEq(tickets.agencyId)))
    .limit(1);
  if (!t?.projectId) return false;
  const [project] = await db
    .select({ status: refurbProjects.status, budget: refurbProjects.budget })
    .from(refurbProjects)
    .where(and(eq(refurbProjects.id, t.projectId), agencyEq(refurbProjects.agencyId)))
    .limit(1);
  if (!project || project.status !== "approved" || project.budget == null) return false;
  const others = await db
    .select({
      status: workOrders.status,
      costEstimate: workOrders.costEstimate,
      finalCost: workOrders.finalCost,
      clientCharge: workOrders.clientCharge,
    })
    .from(workOrders)
    .innerJoin(tickets, eq(workOrders.ticketId, tickets.id))
    .where(and(agencyEq(workOrders.agencyId), eq(tickets.refurbProjectId, t.projectId), sql`${workOrders.id} <> ${workOrderId}`));
  const { quoted, spent } = projectSpend(others);
  return quoted + spent + estimate <= Number(project.budget) + 0.005;
}


// ---------- Agency pays up front ----------

async function advanceTotalsByProject(projectIds: string[]): Promise<Map<string, { advanced: number; owed: number }>> {
  const out = new Map<string, { advanced: number; owed: number }>();
  if (!projectIds.length) return out;
  await ensureAgency();
  const rows = await db
    .select({
      projectId: sql<string>`${landlordLedgerEntries.meta}->>'refurb_project_id'`,
      advanced: sql<string>`coalesce(sum(${landlordLedgerEntries.amount}) filter (where ${landlordLedgerEntries.entryType} = ${ADVANCE}), 0)`,
      owed: sql<string>`coalesce(sum(${landlordLedgerEntries.amount}), 0)`,
    })
    .from(landlordLedgerEntries)
    .where(
      and(
        agencyEq(landlordLedgerEntries.agencyId),
        inArray(landlordLedgerEntries.entryType, [...ADVANCE_ENTRY_TYPES]),
        inArray(sql<string>`${landlordLedgerEntries.meta}->>'refurb_project_id'`, projectIds)
      )
    )
    .groupBy(sql`1`);
  for (const r of rows) {
    out.set(r.projectId, { advanced: Math.round(Number(r.advanced) * 100) / 100, owed: Math.round(Number(r.owed) * 100) / 100 });
  }
  return out;
}

/** What a landlord still owes the agency for work it paid up front, optionally as at a date. */
export async function getOwedToAgency(landlordId: string, asOf?: Date): Promise<number> {
  await ensureAgency();
  const filters = [
    agencyEq(landlordLedgerEntries.agencyId),
    eq(landlordLedgerEntries.landlordId, landlordId),
    inArray(landlordLedgerEntries.entryType, [...ADVANCE_ENTRY_TYPES]),
  ];
  if (asOf) filters.push(sql`${landlordLedgerEntries.occurredAt} <= ${asOf.toISOString()}`);
  const rows = await db
    .select({ entryType: landlordLedgerEntries.entryType, amount: landlordLedgerEntries.amount })
    .from(landlordLedgerEntries)
    .where(and(...filters));
  return owedToAgencyFrom(rows);
}

/**
 * After rent is posted (and fees and the refurb fund taken), repay what the
 * agency paid up front, oldest project first, on each project's agreed terms.
 * Repayment only: nothing is ever added for interest or fees.
 */
export async function recoverAgencyAdvances(data: {
  branchId: string;
  landlordId: string;
  tenancyId?: string | null;
  available: number;
  paymentId?: string | null;
  occurredAt?: Date;
}): Promise<number> {
  if (!(data.available > 0)) return 0;
  await ensureAgency();
  const owedRows = await db
    .select({
      projectId: sql<string>`${landlordLedgerEntries.meta}->>'refurb_project_id'`,
      owed: sql<string>`coalesce(sum(${landlordLedgerEntries.amount}), 0)`,
    })
    .from(landlordLedgerEntries)
    .where(
      and(
        agencyEq(landlordLedgerEntries.agencyId),
        eq(landlordLedgerEntries.landlordId, data.landlordId),
        inArray(landlordLedgerEntries.entryType, [...ADVANCE_ENTRY_TYPES])
      )
    )
    .groupBy(sql`1`);
  const owing = owedRows.filter((r) => r.projectId && Number(r.owed) > 0.004);
  if (!owing.length) return 0;
  const projects = await db
    .select({ id: refurbProjects.id, propertyId: refurbProjects.propertyId, title: refurbProjects.title, meta: refurbProjects.meta, createdAt: refurbProjects.createdAt })
    .from(refurbProjects)
    .where(and(agencyEq(refurbProjects.agencyId), inArray(refurbProjects.id, owing.map((r) => r.projectId))))
    .orderBy(asc(refurbProjects.createdAt));
  let left = data.available;
  let total = 0;
  for (const p of projects) {
    if (left <= 0) break;
    const terms = parseUpfrontTerms(((p.meta ?? {}) as Record<string, unknown>).upfront) ?? { recovery: "all" as const, amount: null };
    const owed = Number(owing.find((r) => r.projectId === p.id)?.owed ?? 0);
    const take = recoveryAmount(terms, left, owed);
    if (take <= 0) continue;
    await insertLandlordLedgerEntry({
      branchId: data.branchId,
      landlordId: data.landlordId,
      propertyId: p.propertyId,
      tenancyId: data.tenancyId,
      entryType: RECOVERY,
      amount: -take,
      paymentId: data.paymentId,
      memo: `Repaid to agency from rent: ${p.title}`.slice(0, 200),
      meta: { refurb_project_id: p.id },
      occurredAt: data.occurredAt,
    });
    left = Math.round((left - take) * 100) / 100;
    total = Math.round((total + take) * 100) / 100;
  }
  return total;
}
