import { eq, and, desc, gte, lte, sql, inArray, isNull } from "drizzle-orm";
import { db } from "../index";
import { agencyEq, currentAgencyId, ensureAgency } from "../agency-scope";
import {
  landlordLedgerEntries,
  landlordStatements,
  landlordPayouts,
  landlords,
  branches,
  documents,
  invoices,
  properties,
} from "../schema";
import { getManagementFeePercent, getVatRate, parseBranchSettings } from "@/lib/branch-settings";
import { feeWithVat, landlordFeePercent } from "@/lib/finance/fees";
import { createDocument } from "./compliance";
import {
  parseStatementUploadFilename,
  statementDownloadFilename,
  statementDownloadPath,
  statementPropertyAddress,
  type LandlordStatementTotals,
  type LandlordStatementWorkLine,
} from "@/lib/pdf/landlord-statement";
import { WORKS_INVOICE_BILLED } from "@/lib/operations/maintenance/constants";
import { ensureJobInvoiceSchema, ensurePropertyStatementSchema } from "@/lib/db/ensure-schema";
import {
  groupLandlordStatementTotals,
  propertiesForIndividualStatements,
  propertyStatementTotals,
} from "@/lib/operations/finance/statement-totals";

export async function insertLandlordLedgerEntry(data: {
  branchId: string;
  landlordId: string;
  propertyId?: string | null;
  tenancyId?: string | null;
  entryType: string;
  amount: number;
  paymentId?: string | null;
  workOrderId?: string | null;
  invoiceId?: string | null;
  statementId?: string | null;
  memo?: string | null;
  meta?: Record<string, unknown>;
  occurredAt?: Date;
}) {
  await ensureAgency();
  await ensureJobInvoiceSchema();
  const [row] = await db
    .insert(landlordLedgerEntries)
    .values({
      agencyId: currentAgencyId(),
      branchId: data.branchId,
      landlordId: data.landlordId,
      propertyId: data.propertyId ?? null,
      tenancyId: data.tenancyId ?? null,
      entryType: data.entryType,
      amount: String(data.amount),
      paymentId: data.paymentId ?? null,
      workOrderId: data.workOrderId ?? null,
      invoiceId: data.invoiceId ?? null,
      statementId: data.statementId ?? null,
      memo: data.memo ?? null,
      meta: data.meta ?? {},
      occurredAt: data.occurredAt ?? new Date(),
    })
    .returning();
  return row;
}

export async function getLandlordBalance(landlordId: string): Promise<number> {
  await ensureAgency();
  const [row] = await db
    .select({ total: sql<string>`coalesce(sum(${landlordLedgerEntries.amount}), 0)` })
    .from(landlordLedgerEntries)
    .where(
      and(
        eq(landlordLedgerEntries.landlordId, landlordId),
        agencyEq(landlordLedgerEntries.agencyId)
      )
    );
  return Number(row?.total ?? 0);
}

export async function postRentReceivedToLandlord(data: {
  branchId: string;
  landlordId: string;
  propertyId?: string | null;
  tenancyId?: string | null;
  rentAmount: number;
  paymentId?: string | null;
  occurredAt?: Date;
}) {
  await ensureAgency();
  const [branch] = await db
    .select()
    .from(branches)
    .where(and(eq(branches.id, data.branchId), agencyEq(branches.agencyId)))
    .limit(1);
  const settings = parseBranchSettings(branch?.settings);
  const [landlord] = await db
    .select({ serviceLevel: landlords.serviceLevel, feePercent: landlords.feePercent })
    .from(landlords)
    .where(and(eq(landlords.id, data.landlordId), agencyEq(landlords.agencyId)))
    .limit(1);
  const feePercent = landlordFeePercent(landlord, getManagementFeePercent(settings));
  const vatRate = getVatRate(settings);
  const { net, vat, gross: fee } = feeWithVat(data.rentAmount * (feePercent / 100), vatRate);

  await insertLandlordLedgerEntry({
    branchId: data.branchId,
    landlordId: data.landlordId,
    propertyId: data.propertyId,
    tenancyId: data.tenancyId,
    entryType: "rent_received",
    amount: data.rentAmount,
    paymentId: data.paymentId,
    memo: "Rent received",
    occurredAt: data.occurredAt,
  });

  if (fee > 0) {
    await insertLandlordLedgerEntry({
      branchId: data.branchId,
      landlordId: data.landlordId,
      propertyId: data.propertyId,
      tenancyId: data.tenancyId,
      entryType: "management_fee",
      amount: -fee,
      paymentId: data.paymentId,
      memo: vat ? `Management fee ${feePercent}% + VAT` : `Management fee ${feePercent}%`,
      meta: { fee_percent: feePercent, net, vat, vat_rate: vatRate },
      occurredAt: data.occurredAt,
    });
  }

  // The landlord's refurb fund for this home, if they've set one up. Never blocks the rent posting.
  const { holdBackForRefurbFund } = await import("@/lib/refurb/projects");
  const held = await holdBackForRefurbFund({
    branchId: data.branchId,
    landlordId: data.landlordId,
    propertyId: data.propertyId,
    tenancyId: data.tenancyId,
    rentAmount: data.rentAmount,
    paymentId: data.paymentId,
    occurredAt: data.occurredAt,
  }).catch((err) => {
    console.error("[refurb] hold-back failed", err);
    return 0;
  });

  // Repay work the agency paid up front for this landlord, on the terms they agreed.
  const { recoverAgencyAdvances } = await import("@/lib/refurb/projects");
  const repaid = await recoverAgencyAdvances({
    branchId: data.branchId,
    landlordId: data.landlordId,
    tenancyId: data.tenancyId,
    available: Math.round((data.rentAmount - fee - held) * 100) / 100,
    paymentId: data.paymentId,
    occurredAt: data.occurredAt,
  }).catch((err) => {
    console.error("[refurb] up-front repayment failed", err);
    return 0;
  });

  return { rent: data.rentAmount, fee, held, repaid };
}

export async function postLandlordAdjustment(data: {
  branchId: string;
  landlordId: string;
  amount: number;
  memo?: string;
  propertyId?: string | null;
}) {
  await ensureAgency();
  return insertLandlordLedgerEntry({
    branchId: data.branchId,
    landlordId: data.landlordId,
    propertyId: data.propertyId,
    entryType: "adjustment",
    amount: data.amount,
    memo: data.memo ?? "Adjustment",
  });
}

export async function postWorkOrderCostToLandlord(data: {
  branchId: string;
  landlordId: string;
  propertyId?: string | null;
  tenancyId?: string | null;
  workOrderId: string;
  invoiceId?: string | null;
  amount: number;
  memo?: string;
  occurredAt?: Date;
}) {
  await ensureAgency();
  return insertLandlordLedgerEntry({
    branchId: data.branchId,
    landlordId: data.landlordId,
    propertyId: data.propertyId,
    tenancyId: data.tenancyId,
    entryType: "work_order_cost",
    amount: -Math.abs(data.amount),
    workOrderId: data.workOrderId,
    invoiceId: data.invoiceId ?? null,
    memo: data.memo ?? "Maintenance cost",
    occurredAt: data.occurredAt,
  });
}

export async function listLandlordLedger(landlordId: string) {
  await ensureAgency();
  return db
    .select()
    .from(landlordLedgerEntries)
    .where(
      and(
        eq(landlordLedgerEntries.landlordId, landlordId),
        agencyEq(landlordLedgerEntries.agencyId)
      )
    )
    .orderBy(desc(landlordLedgerEntries.occurredAt));
}

export async function listLandlordBalances(branchId: string) {
  await ensureAgency();
  const rows = await db
    .select({
      landlordId: landlords.id,
      firstName: landlords.firstName,
      lastName: landlords.lastName,
      balance: sql<string>`coalesce(sum(${landlordLedgerEntries.amount}), 0)`,
    })
    .from(landlords)
    .leftJoin(landlordLedgerEntries, eq(landlordLedgerEntries.landlordId, landlords.id))
    .where(and(eq(landlords.branchId, branchId), agencyEq(landlords.agencyId)))
    .groupBy(landlords.id, landlords.firstName, landlords.lastName);

  return rows
    .map((r) => ({
      landlordId: r.landlordId,
      name: `${r.firstName} ${r.lastName}`.trim(),
      balance: Number(r.balance),
    }))
    .sort((a, b) => b.balance - a.balance);
}

type LedgerRow = typeof landlordLedgerEntries.$inferSelect;

async function propertyAddressMap(propertyIds: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(propertyIds.filter(Boolean))];
  const map = new Map<string, string>();
  if (unique.length === 0) return map;
  const rows = await db
    .select({ id: properties.id, displayAddress: properties.displayAddress })
    .from(properties)
    .where(and(inArray(properties.id, unique), agencyEq(properties.agencyId)));
  for (const row of rows) map.set(row.id, row.displayAddress);
  return map;
}

async function resolveWorksLine(
  work: LedgerRow,
  addressById: Map<string, string>
): Promise<{ line: LandlordStatementWorkLine; invoiceId: string | null }> {
  let inv =
    work.invoiceId != null
      ? (
          await db
            .select()
            .from(invoices)
            .where(and(eq(invoices.id, work.invoiceId), agencyEq(invoices.agencyId)))
            .limit(1)
        )[0]
      : null;
  if (!inv && work.workOrderId) {
    const [byJob] = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.workOrderId, work.workOrderId), agencyEq(invoices.agencyId)))
      .limit(1);
    inv = byJob ?? null;
  }

  const meta =
    inv && typeof inv.meta === "object" && inv.meta
      ? (inv.meta as Record<string, unknown>)
      : {};
  const dated = inv?.dueDate ?? work.occurredAt.toISOString().slice(0, 10);
  const summary =
    (typeof meta.ticket_summary === "string" && meta.ticket_summary) ||
    work.memo ||
    "Maintenance";
  const address =
    (typeof meta.property_address === "string" && meta.property_address) ||
    (work.propertyId ? addressById.get(work.propertyId) : "") ||
    "";
  return {
    invoiceId: inv?.id ?? null,
    line: {
      dated,
      address,
      summary,
      amount: Math.abs(Number(work.amount)),
    },
  };
}

export async function buildStatementTotalsFromLedger(
  entries: LedgerRow[]
): Promise<{ totals: LandlordStatementTotals; billedInvoiceIds: string[] }> {
  await ensureAgency();
  const addressById = await propertyAddressMap(
    entries.map((e) => e.propertyId).filter((id): id is string => Boolean(id))
  );
  const billedInvoiceIds: string[] = [];
  const prepared = [];

  for (const e of entries) {
    if (e.entryType === "work_order_cost") {
      const resolved = await resolveWorksLine(e, addressById);
      if (resolved.invoiceId) billedInvoiceIds.push(resolved.invoiceId);
      prepared.push({
        propertyId: e.propertyId,
        entryType: e.entryType,
        amount: Number(e.amount),
        work: resolved.line,
      });
    } else {
      prepared.push({
        propertyId: e.propertyId,
        entryType: e.entryType,
        amount: Number(e.amount),
      });
    }
  }

  return {
    totals: groupLandlordStatementTotals({ entries: prepared, propertyAddressById: addressById }),
    billedInvoiceIds: [...new Set(billedInvoiceIds)],
  };
}

async function ledgerEntriesForPeriod(opts: {
  branchId: string;
  from: string;
  to: string;
  landlordId?: string;
}) {
  const fromIso = `${opts.from}T00:00:00.000Z`;
  const toIso = `${opts.to}T23:59:59.999Z`;
  const filters = [
    eq(landlordLedgerEntries.branchId, opts.branchId),
    agencyEq(landlordLedgerEntries.agencyId),
    gte(landlordLedgerEntries.occurredAt, new Date(fromIso)),
    lte(landlordLedgerEntries.occurredAt, new Date(toIso)),
  ];
  if (opts.landlordId) filters.push(eq(landlordLedgerEntries.landlordId, opts.landlordId));
  return db
    .select()
    .from(landlordLedgerEntries)
    .where(and(...filters));
}

export async function statementTotalsForDownload(statement: {
  branchId: string;
  landlordId: string;
  periodFrom: string;
  periodTo: string;
  propertyId?: string | null;
  totals: unknown;
}): Promise<LandlordStatementTotals> {
  await ensureAgency();
  const stored = (statement.totals ?? {}) as LandlordStatementTotals;
  if (Array.isArray(stored.properties) && stored.properties.length > 0) return stored;
  // Property statements always store their own totals; never rebuild them portfolio-wide.
  if (statement.propertyId) return stored;

  const entries = await ledgerEntriesForPeriod({
    branchId: statement.branchId,
    from: statement.periodFrom,
    to: statement.periodTo,
    landlordId: statement.landlordId,
  });
  if (entries.length === 0) return stored;
  const { totals } = await buildStatementTotalsFromLedger(entries);
  return {
    ...stored,
    ...totals,
    works: totals.works?.length ? totals.works : stored.works,
  };
}

export async function generateLandlordStatements(
  branchId: string,
  from: string,
  to: string
) {
  await ensureAgency();
  await ensurePropertyStatementSchema();
  const { chargeUnbilledWorkInvoicesForPeriod } = await import(
    "@/lib/operations/maintenance/work-order-invoice"
  );
  await chargeUnbilledWorkInvoicesForPeriod(branchId, to);

  const entries = await ledgerEntriesForPeriod({ branchId, from, to });
  const byLandlord = new Map<string, LedgerRow[]>();
  for (const e of entries) {
    const list = byLandlord.get(e.landlordId) ?? [];
    list.push(e);
    byLandlord.set(e.landlordId, list);
  }

  const { tenantCreditByLandlord } = await import("./tenant-credit");
  const heldForTenants = await tenantCreditByLandlord(branchId);

  const created = [];
  for (const [landlordId, landlordEntries] of byLandlord) {
    const [ll] = await db
      .select()
      .from(landlords)
      .where(and(eq(landlords.id, landlordId), agencyEq(landlords.agencyId)))
      .limit(1);
    const { totals: ledgerTotals, billedInvoiceIds } = await buildStatementTotalsFromLedger(landlordEntries);
    const held = heldForTenants.get(landlordId) ?? 0;
    // Shown as a note only: it is the tenants' money until the rent it covers falls due.
    const withHeld = held > 0 ? { ...ledgerTotals, heldForTenants: held } : ledgerTotals;
    // Shown as a note: what the landlord still owes the agency for work it paid up front.
    const { getOwedToAgency } = await import("@/lib/refurb/projects");
    const owed = await getOwedToAgency(landlordId, new Date(`${to}T23:59:59.999Z`)).catch(() => 0);
    const totals = owed > 0 ? { ...withHeld, owedToAgency: owed } : withHeld;
    const billed = new Set(billedInvoiceIds);

    const [stmt] = await db
      .insert(landlordStatements)
      .values({
        agencyId: currentAgencyId(),
        branchId,
        landlordId,
        periodFrom: from,
        periodTo: to,
        totals,
        status: "issued",
        issuedAt: new Date(),
      })
      .returning();

    const filename = `statement-${from}-${to}.pdf`;
    const url = statementDownloadPath(stmt.id);
    const doc = await createDocument({
      branchId,
      entityType: "landlord",
      entityId: landlordId,
      kind: "statement",
      url,
      filename,
    });

    const [updated] = await db
      .update(landlordStatements)
      .set({ documentId: doc.id })
      .where(and(eq(landlordStatements.id, stmt.id), agencyEq(landlordStatements.agencyId)))
      .returning();

    for (const entry of landlordEntries) {
      if (entry.entryType !== "work_order_cost") continue;
      await db
        .update(landlordLedgerEntries)
        .set({ statementId: stmt.id })
        .where(
          and(eq(landlordLedgerEntries.id, entry.id), agencyEq(landlordLedgerEntries.agencyId))
        );
    }

    for (const invoiceId of billed) {
      const [existing] = await db
        .select()
        .from(invoices)
        .where(and(eq(invoices.id, invoiceId), agencyEq(invoices.agencyId)))
        .limit(1);
      if (!existing) continue;
      const meta =
        typeof existing.meta === "object" && existing.meta
          ? (existing.meta as Record<string, unknown>)
          : {};
      await db
        .update(invoices)
        .set({
          status: WORKS_INVOICE_BILLED,
          meta: { ...meta, statement_id: stmt.id },
        })
        .where(and(eq(invoices.id, invoiceId), agencyEq(invoices.agencyId)));
    }

    const propertyStatements = await createPropertyStatements({
      branchId,
      landlordId,
      parentStatementId: stmt.id,
      landlordName: ll ? `${ll.firstName} ${ll.lastName}`.trim() : "",
      from,
      to,
      totals,
    });

    created.push({
      statement: updated ?? stmt,
      document: doc,
      name: ll ? `${ll.firstName} ${ll.lastName}` : "",
      propertyStatements,
    });
  }

  return created;
}

/** One individual statement per property, alongside the overall client statement. */
async function createPropertyStatements(opts: {
  branchId: string;
  landlordId: string;
  parentStatementId: string;
  landlordName: string;
  from: string;
  to: string;
  totals: LandlordStatementTotals;
}) {
  const created = [];
  for (const property of propertiesForIndividualStatements(opts.totals)) {
    const [stmt] = await db
      .insert(landlordStatements)
      .values({
        agencyId: currentAgencyId(),
        branchId: opts.branchId,
        landlordId: opts.landlordId,
        propertyId: property.id,
        parentStatementId: opts.parentStatementId,
        periodFrom: opts.from,
        periodTo: opts.to,
        totals: propertyStatementTotals(property),
        status: "issued",
        issuedAt: new Date(),
      })
      .returning();

    const doc = await createDocument({
      branchId: opts.branchId,
      entityType: "landlord",
      entityId: opts.landlordId,
      kind: "statement",
      url: statementDownloadPath(stmt.id),
      filename: statementDownloadFilename(opts.landlordName, opts.from, opts.to, property.address),
    });

    const [updated] = await db
      .update(landlordStatements)
      .set({ documentId: doc.id })
      .where(and(eq(landlordStatements.id, stmt.id), agencyEq(landlordStatements.agencyId)))
      .returning();

    created.push({ statement: updated ?? stmt, document: doc, address: property.address });
  }
  return created;
}

export async function listLandlordStatements(branchId: string) {
  await ensureAgency();
  await ensurePropertyStatementSchema();
  return db
    .select({
      statement: landlordStatements,
      firstName: landlords.firstName,
      lastName: landlords.lastName,
      document: documents,
    })
    .from(landlordStatements)
    .innerJoin(landlords, eq(landlordStatements.landlordId, landlords.id))
    .leftJoin(documents, eq(landlordStatements.documentId, documents.id))
    .where(
      and(eq(landlordStatements.branchId, branchId), agencyEq(landlordStatements.agencyId))
    )
    .orderBy(desc(landlordStatements.createdAt));
}

export async function createLandlordPayout(data: {
  branchId: string;
  landlordId: string;
  amount?: number;
  method?: string;
}) {
  await ensureAgency();
  const balance = await getLandlordBalance(data.landlordId);
  const amount = data.amount ?? balance;
  if (amount <= 0) return null;

  const [payout] = await db
    .insert(landlordPayouts)
    .values({
      agencyId: currentAgencyId(),
      branchId: data.branchId,
      landlordId: data.landlordId,
      amount: String(amount),
      method: data.method ?? "bank_transfer",
    })
    .returning();

  await insertLandlordLedgerEntry({
    branchId: data.branchId,
    landlordId: data.landlordId,
    entryType: "payout",
    amount: -amount,
    memo: "Landlord payout",
    meta: { payout_id: payout.id },
  });

  return payout;
}

export async function getLandlordStatementForDownload(id: string) {
  await ensureAgency();
  await ensurePropertyStatementSchema();
  const [row] = await db
    .select({
      statement: landlordStatements,
      firstName: landlords.firstName,
      lastName: landlords.lastName,
    })
    .from(landlordStatements)
    .innerJoin(landlords, eq(landlordStatements.landlordId, landlords.id))
    .where(and(eq(landlordStatements.id, id), agencyEq(landlordStatements.agencyId)))
    .limit(1);
  return row ?? null;
}

export async function getLandlordStatementForView(id: string) {
  await ensureAgency();
  const row = await getLandlordStatementForDownload(id);
  if (!row) return null;
  const totals = await statementTotalsForDownload(row.statement);
  return {
    statement: row.statement,
    firstName: row.firstName,
    lastName: row.lastName,
    landlordName: `${row.firstName} ${row.lastName}`.trim() || "Landlord",
    propertyAddress: statementPropertyAddress(row.statement),
    totals,
  };
}

export async function findLandlordStatementByUpload(landlordId: string, filename: string) {
  await ensureAgency();
  await ensurePropertyStatementSchema();
  const parsed = parseStatementUploadFilename(filename);
  if (!parsed) return null;

  const [row] = await db
    .select({
      statement: landlordStatements,
      firstName: landlords.firstName,
      lastName: landlords.lastName,
    })
    .from(landlordStatements)
    .innerJoin(landlords, eq(landlordStatements.landlordId, landlords.id))
    .where(
      and(
        eq(landlordStatements.landlordId, landlordId),
        eq(landlordStatements.periodFrom, parsed.from),
        eq(landlordStatements.periodTo, parsed.to),
        isNull(landlordStatements.propertyId),
        agencyEq(landlordStatements.agencyId)
      )
    )
    .orderBy(desc(landlordStatements.createdAt))
    .limit(1);
  return row ?? null;
}

export async function listLandlordPayouts(branchId: string) {
  await ensureAgency();
  return db
    .select({
      payout: landlordPayouts,
      firstName: landlords.firstName,
      lastName: landlords.lastName,
    })
    .from(landlordPayouts)
    .innerJoin(landlords, eq(landlordPayouts.landlordId, landlords.id))
    .where(and(eq(landlordPayouts.branchId, branchId), agencyEq(landlordPayouts.agencyId)))
    .orderBy(desc(landlordPayouts.paidAt));
}

/** One-off letting fee (plus VAT) charged to the landlord when a tenancy starts. */
export async function chargeLettingFee(data: {
  branchId: string;
  landlordId: string;
  propertyId: string;
  tenancyId: string;
}) {
  await ensureAgency();
  const [landlord] = await db
    .select({ lettingFee: landlords.lettingFee })
    .from(landlords)
    .where(and(eq(landlords.id, data.landlordId), agencyEq(landlords.agencyId)))
    .limit(1);
  const amount = Number(landlord?.lettingFee ?? 0);
  if (!(amount > 0)) return null;
  const [branch] = await db
    .select()
    .from(branches)
    .where(and(eq(branches.id, data.branchId), agencyEq(branches.agencyId)))
    .limit(1);
  const vatRate = getVatRate(parseBranchSettings(branch?.settings));
  const { net, vat, gross } = feeWithVat(amount, vatRate);
  return insertLandlordLedgerEntry({
    branchId: data.branchId,
    landlordId: data.landlordId,
    propertyId: data.propertyId,
    tenancyId: data.tenancyId,
    entryType: "letting_fee",
    amount: -gross,
    memo: vat ? "Letting fee + VAT" : "Letting fee",
    meta: { net, vat, vat_rate: vatRate },
  });
}

/** Ledger lines between two dates (inclusive), with landlord and property names, for exports. */
export async function listLandlordLedgerBetween(opts: { from: string; to: string; landlordId?: string }) {
  await ensureAgency();
  return db
    .select({
      entry: landlordLedgerEntries,
      landlordFirstName: landlords.firstName,
      landlordLastName: landlords.lastName,
      propertyAddress: properties.displayAddress,
    })
    .from(landlordLedgerEntries)
    .innerJoin(landlords, eq(landlordLedgerEntries.landlordId, landlords.id))
    .leftJoin(properties, eq(landlordLedgerEntries.propertyId, properties.id))
    .where(
      and(
        agencyEq(landlordLedgerEntries.agencyId),
        gte(landlordLedgerEntries.occurredAt, new Date(`${opts.from}T00:00:00Z`)),
        lte(landlordLedgerEntries.occurredAt, new Date(`${opts.to}T23:59:59.999Z`)),
        ...(opts.landlordId ? [eq(landlordLedgerEntries.landlordId, opts.landlordId)] : [])
      )
    )
    .orderBy(landlordLedgerEntries.occurredAt);
}

/** Non-resident landlords who need tax withheld, with this quarter's figures. */
export async function listNrlWithholdLandlords(branchId: string, quarter: { key: string; from: string; to: string }) {
  await ensureAgency();
  const rows = await db
    .select()
    .from(landlords)
    .where(and(eq(landlords.branchId, branchId), eq(landlords.nrlStatus, "withhold"), agencyEq(landlords.agencyId)));
  const out = [];
  for (const l of rows) {
    const entries = await listLandlordLedgerBetween({ from: quarter.from, to: quarter.to, landlordId: l.id });
    const lines = entries.map((e) => e.entry);
    // Tax withheld for this quarter may be posted after it ends, so match on the quarter key too.
    const withheldForQuarter = await db
      .select({ amount: landlordLedgerEntries.amount })
      .from(landlordLedgerEntries)
      .where(
        and(
          eq(landlordLedgerEntries.landlordId, l.id),
          eq(landlordLedgerEntries.entryType, "nrl_tax"),
          agencyEq(landlordLedgerEntries.agencyId),
          sql`${landlordLedgerEntries.meta}->>'quarter' = ${quarter.key}`
        )
      );
    out.push({
      landlord: l,
      lines: [
        ...lines.filter((e) => e.entryType !== "nrl_tax"),
        ...withheldForQuarter.map((w) => ({ entryType: "nrl_tax", amount: w.amount })),
      ],
    });
  }
  return out;
}

export async function withholdNrlTax(data: {
  branchId: string;
  landlordId: string;
  amount: number;
  quarterKey: string;
  quarterLabel: string;
}) {
  return insertLandlordLedgerEntry({
    branchId: data.branchId,
    landlordId: data.landlordId,
    entryType: "nrl_tax",
    amount: -Math.abs(data.amount),
    memo: `Non-resident landlord tax withheld, ${data.quarterLabel}`,
    meta: { quarter: data.quarterKey },
  });
}
