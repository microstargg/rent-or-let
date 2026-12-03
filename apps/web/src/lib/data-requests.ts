import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { agencyEq, ensureAgency } from "@/lib/db/agency-scope";
import {
  activityLog,
  agreementEvents,
  agreementSignatures,
  complaints,
  documents,
  emailMessages,
  enquiries,
  inspections,
  invoices,
  landlordInvites,
  landlordLedgerEntries,
  landlordPayouts,
  landlordProfiles,
  landlords,
  landlordStatements,
  ledgerEntries,
  notices,
  payments,
  petRequests,
  properties,
  renterDocuments,
  renterInvites,
  renterProfiles,
  renters,
  tenancies,
  tenancyAgreements,
  tenancyParties,
  tenantApplications,
  ticketMessages,
  tickets,
  viewings,
} from "@/lib/db/schema";
import { renterOnTenancy } from "@/lib/db/renter-tenancy";
import { deletePrivateFile } from "@/lib/storage/private-files";

/**
 * Subject access and erasure requests (UK GDPR Articles 15 and 17).
 *
 * A request is found by email address, because that is what people write in with.
 * Export gathers every record in this agency that is about that person. Erase deletes
 * what the agency has no reason to keep and lists what it must keep, with the reason,
 * so staff can explain it in their reply. See docs/legal/data-requests-and-complaints.md.
 */

type Row = Record<string, unknown>;

/** Never hand out secrets or internal keys, even to the person they belong to. */
const HIDDEN_KEY = /token|secret|hash|password|key$|enc$/i;

function clean(rows: Row[]): Row[] {
  return rows.map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => !HIDDEN_KEY.test(k))));
}

const emailIs = (column: Parameters<typeof eq>[0], email: string): SQL => sql`lower(${column}) = ${email}`;

export function normaliseEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

async function idsOf<T extends { id: string }>(rows: Promise<T[]>): Promise<string[]> {
  return (await rows).map((r) => r.id);
}

/** Who this email address is in the agency's records. */
export async function findPeople(rawEmail: string) {
  await ensureAgency();
  const email = normaliseEmail(rawEmail);
  const [renterRows, landlordRows] = await Promise.all([
    db
      .select({ id: renters.id, firstName: renters.firstName, lastName: renters.lastName })
      .from(renters)
      .where(and(agencyEq(renters.agencyId), emailIs(renters.email, email))),
    db
      .select({ id: landlords.id, firstName: landlords.firstName, lastName: landlords.lastName })
      .from(landlords)
      .where(and(agencyEq(landlords.agencyId), emailIs(landlords.email, email))),
  ]);
  return { email, renters: renterRows, landlords: landlordRows };
}

async function tenancyIdsForRenters(renterIds: string[]): Promise<string[]> {
  if (!renterIds.length) return [];
  const rows = await db
    .select({ id: tenancies.id })
    .from(tenancies)
    .where(and(agencyEq(tenancies.agencyId), or(...renterIds.map((id) => renterOnTenancy(id)))));
  return rows.map((r) => r.id);
}

const none = Promise.resolve([] as Row[]);

/** Everything held about one person, as plain JSON sections. */
export async function exportPersonData(rawEmail: string) {
  const people = await findPeople(rawEmail);
  const { email } = people;
  const renterIds = people.renters.map((r) => r.id);
  const landlordIds = people.landlords.map((l) => l.id);
  const tenancyIds = await tenancyIdsForRenters(renterIds);
  const propertyIds = landlordIds.length
    ? await idsOf(
        db
          .select({ id: properties.id })
          .from(properties)
          .where(and(agencyEq(properties.agencyId), inArray(properties.landlordId, landlordIds)))
      )
    : [];
  const ticketIds = tenancyIds.length
    ? await idsOf(
        db
          .select({ id: tickets.id })
          .from(tickets)
          .where(and(agencyEq(tickets.agencyId), inArray(tickets.tenancyId, tenancyIds)))
      )
    : [];
  const agreementIds = tenancyIds.length
    ? await idsOf(
        db
          .select({ id: tenancyAgreements.id })
          .from(tenancyAgreements)
          .where(and(agencyEq(tenancyAgreements.agencyId), inArray(tenancyAgreements.tenancyId, tenancyIds)))
      )
    : [];

  // Rows linked to the person's tenancies, for tables that have agency_id and tenancy_id.
  type TenancyTable = typeof invoices | typeof payments | typeof ledgerEntries | typeof tickets | typeof inspections | typeof notices | typeof petRequests | typeof tenancyAgreements;
  const byTenancy = (table: TenancyTable): Promise<Row[]> =>
    tenancyIds.length
      ? (db
          .select()
          .from(table as typeof invoices)
          .where(and(agencyEq(table.agencyId), inArray(table.tenancyId, tenancyIds))) as Promise<Row[]>)
      : none;

  const entityIds = [...renterIds, ...landlordIds, ...tenancyIds, ...ticketIds];

  const [
    renterRows,
    renterProfileRows,
    renterInviteRows,
    renterDocumentRows,
    landlordRows,
    landlordProfileRows,
    landlordInviteRows,
    enquiryRows,
    applicationRows,
    viewingRows,
    complaintRows,
    partyRows,
    tenancyRows,
    invoiceRows,
    paymentRows,
    ledgerRows,
    ticketRows,
    ticketMessageRows,
    inspectionRows,
    noticeRows,
    petRows,
    agreementRows,
    signatureRows,
    agreementEventRows,
    propertyRows,
    landlordLedgerRows,
    statementRows,
    payoutRows,
    documentRows,
    emailRows,
    activityRows,
  ] = await Promise.all([
    renterIds.length ? db.select().from(renters).where(and(agencyEq(renters.agencyId), inArray(renters.id, renterIds))) : none,
    renterIds.length
      ? db.select().from(renterProfiles).where(and(agencyEq(renterProfiles.agencyId), inArray(renterProfiles.renterId, renterIds)))
      : none,
    db.select().from(renterInvites).where(and(agencyEq(renterInvites.agencyId), emailIs(renterInvites.email, email))),
    renterIds.length
      ? db
          .select()
          .from(renterDocuments)
          .where(and(agencyEq(renterDocuments.agencyId), inArray(renterDocuments.renterId, renterIds)))
      : none,
    landlordIds.length
      ? db.select().from(landlords).where(and(agencyEq(landlords.agencyId), inArray(landlords.id, landlordIds)))
      : none,
    landlordIds.length
      ? db
          .select()
          .from(landlordProfiles)
          .where(and(agencyEq(landlordProfiles.agencyId), inArray(landlordProfiles.landlordId, landlordIds)))
      : none,
    db.select().from(landlordInvites).where(and(agencyEq(landlordInvites.agencyId), emailIs(landlordInvites.email, email))),
    db.select().from(enquiries).where(and(agencyEq(enquiries.agencyId), emailIs(enquiries.email, email))),
    db.select().from(tenantApplications).where(and(agencyEq(tenantApplications.agencyId), emailIs(tenantApplications.email, email))),
    db.select().from(viewings).where(and(agencyEq(viewings.agencyId), emailIs(viewings.attendeeEmail, email))),
    db.select().from(complaints).where(and(agencyEq(complaints.agencyId), emailIs(complaints.tenantEmail, email))),
    db
      .select()
      .from(tenancyParties)
      .where(
        and(
          agencyEq(tenancyParties.agencyId),
          renterIds.length
            ? or(emailIs(tenancyParties.email, email), inArray(tenancyParties.renterId, renterIds))
            : emailIs(tenancyParties.email, email)
        )
      ),
    tenancyIds.length
      ? db.select().from(tenancies).where(and(agencyEq(tenancies.agencyId), inArray(tenancies.id, tenancyIds)))
      : none,
    byTenancy(invoices),
    byTenancy(payments),
    byTenancy(ledgerEntries),
    byTenancy(tickets),
    ticketIds.length
      ? db.select().from(ticketMessages).where(and(agencyEq(ticketMessages.agencyId), inArray(ticketMessages.ticketId, ticketIds)))
      : none,
    byTenancy(inspections),
    byTenancy(notices),
    byTenancy(petRequests),
    byTenancy(tenancyAgreements),
    db.select().from(agreementSignatures).where(and(agencyEq(agreementSignatures.agencyId), emailIs(agreementSignatures.email, email))),
    agreementIds.length
      ? db
          .select()
          .from(agreementEvents)
          .where(and(agencyEq(agreementEvents.agencyId), inArray(agreementEvents.agreementId, agreementIds)))
      : none,
    propertyIds.length
      ? db.select().from(properties).where(and(agencyEq(properties.agencyId), inArray(properties.id, propertyIds)))
      : none,
    landlordIds.length
      ? db
          .select()
          .from(landlordLedgerEntries)
          .where(and(agencyEq(landlordLedgerEntries.agencyId), inArray(landlordLedgerEntries.landlordId, landlordIds)))
      : none,
    landlordIds.length
      ? db
          .select()
          .from(landlordStatements)
          .where(and(agencyEq(landlordStatements.agencyId), inArray(landlordStatements.landlordId, landlordIds)))
      : none,
    landlordIds.length
      ? db
          .select()
          .from(landlordPayouts)
          .where(and(agencyEq(landlordPayouts.agencyId), inArray(landlordPayouts.landlordId, landlordIds)))
      : none,
    entityIds.length
      ? db
          .select({
            id: documents.id,
            entityType: documents.entityType,
            entityId: documents.entityId,
            kind: documents.kind,
            filename: documents.filename,
            createdAt: documents.createdAt,
          })
          .from(documents)
          .where(and(agencyEq(documents.agencyId), inArray(documents.entityId, entityIds)))
      : none,
    db
      .select()
      .from(emailMessages)
      .where(and(agencyEq(emailMessages.agencyId), or(emailIs(emailMessages.fromEmail, email), emailIs(emailMessages.toEmail, email)))),
    entityIds.length
      ? db
          .select({
            createdAt: activityLog.createdAt,
            entityType: activityLog.entityType,
            entityId: activityLog.entityId,
            action: activityLog.action,
            summary: activityLog.summary,
          })
          .from(activityLog)
          .where(and(agencyEq(activityLog.agencyId), inArray(activityLog.entityId, entityIds)))
      : none,
  ]);

  const sections: Record<string, Row[]> = {
    renter_records: renterRows,
    portal_accounts_tenant: renterProfileRows,
    portal_invites_tenant: renterInviteRows,
    renter_documents: renterDocumentRows,
    landlord_records: landlordRows,
    portal_accounts_landlord: landlordProfileRows,
    portal_invites_landlord: landlordInviteRows,
    enquiries: enquiryRows,
    tenant_applications: applicationRows,
    viewings: viewingRows,
    complaints: complaintRows,
    tenancy_parties: partyRows,
    tenancies: tenancyRows,
    rent_invoices: invoiceRows,
    payments: paymentRows,
    rent_ledger: ledgerRows,
    repair_tickets: ticketRows,
    repair_messages: ticketMessageRows,
    inspections: inspectionRows,
    notices: noticeRows,
    pet_requests: petRows,
    tenancy_agreements: agreementRows,
    agreement_signatures: signatureRows,
    agreement_events: agreementEventRows,
    landlord_properties: propertyRows,
    landlord_ledger: landlordLedgerRows,
    landlord_statements: statementRows,
    landlord_payouts: payoutRows,
    documents: documentRows,
    emails: emailRows,
    history: activityRows,
  };

  const cleaned = Object.fromEntries(
    Object.entries(sections)
      .map(([k, rows]) => [k, clean(rows as Row[])] as const)
      .filter(([, rows]) => rows.length > 0)
  );
  const counts = Object.fromEntries(Object.entries(cleaned).map(([k, rows]) => [k, rows.length]));
  return { email, people, counts, sections: cleaned };
}

export interface ErasurePlan {
  email: string;
  remove: { label: string; count: number }[];
  keep: { label: string; count: number; reason: string }[];
}

/**
 * What erasing this email would delete and what must be kept. Run with apply=false to
 * preview, then apply=true. Records the agency must keep by law stay as they are; the
 * reply to the person should say which and why.
 */
export async function erasePerson(rawEmail: string, apply: boolean): Promise<ErasurePlan> {
  const people = await findPeople(rawEmail);
  const { email } = people;

  // Renters with any tenancy are part of the tenancy record (kept 6 years after it ends).
  const renterTenancies = await Promise.all(
    people.renters.map(async (r) => ({ id: r.id, tenancies: (await tenancyIdsForRenters([r.id])).length }))
  );
  const renterIdsWithoutTenancy = renterTenancies.filter((r) => r.tenancies === 0).map((r) => r.id);
  const rentersKept = renterTenancies.filter((r) => r.tenancies > 0).length;

  const enquiryWhere = and(agencyEq(enquiries.agencyId), emailIs(enquiries.email, email));
  // An approved application is part of the tenancy record; the rest can go.
  const applicationWhere = and(
    agencyEq(tenantApplications.agencyId),
    emailIs(tenantApplications.email, email),
    sql`${tenantApplications.status} <> 'approved'`
  );
  const approvedApplicationWhere = and(
    agencyEq(tenantApplications.agencyId),
    emailIs(tenantApplications.email, email),
    eq(tenantApplications.status, "approved")
  );
  const viewingWhere = and(agencyEq(viewings.agencyId), emailIs(viewings.attendeeEmail, email));
  const renterInviteWhere = and(agencyEq(renterInvites.agencyId), emailIs(renterInvites.email, email));
  const landlordInviteWhere = and(agencyEq(landlordInvites.agencyId), emailIs(landlordInvites.email, email));
  const complaintWhere = and(agencyEq(complaints.agencyId), emailIs(complaints.tenantEmail, email));

  const count = async (q: Promise<{ id: string }[]>) => (await q).length;
  const [enquiryCount, applicationCount, approvedCount, viewingCount, renterInviteCount, landlordInviteCount, complaintCount] =
    await Promise.all([
      count(db.select({ id: enquiries.id }).from(enquiries).where(enquiryWhere)),
      count(db.select({ id: tenantApplications.id }).from(tenantApplications).where(applicationWhere)),
      count(db.select({ id: tenantApplications.id }).from(tenantApplications).where(approvedApplicationWhere)),
      count(db.select({ id: viewings.id }).from(viewings).where(viewingWhere)),
      count(db.select({ id: renterInvites.id }).from(renterInvites).where(renterInviteWhere)),
      count(db.select({ id: landlordInvites.id }).from(landlordInvites).where(landlordInviteWhere)),
      count(db.select({ id: complaints.id }).from(complaints).where(complaintWhere)),
    ]);
  const renterDocs = renterIdsWithoutTenancy.length
    ? await db
        .select({ id: renterDocuments.id, storageKey: renterDocuments.storageKey })
        .from(renterDocuments)
        .where(and(agencyEq(renterDocuments.agencyId), inArray(renterDocuments.renterId, renterIdsWithoutTenancy)))
    : [];

  const plan: ErasurePlan = {
    email,
    remove: [
      { label: "Enquiries", count: enquiryCount },
      { label: "Applications that didn't lead to a tenancy", count: applicationCount },
      { label: "Viewings", count: viewingCount },
      { label: "Unused portal invites", count: renterInviteCount + landlordInviteCount },
      { label: "Renter records with no tenancy (and their documents)", count: renterIdsWithoutTenancy.length },
      { label: "Renter documents (ID, references, Right to Rent)", count: renterDocs.length },
    ].filter((r) => r.count > 0),
    keep: [
      {
        label: "Renters on a tenancy, their tenancy, rent and repair records",
        count: rentersKept,
        reason: "Tenancy and financial records are kept for 6 years after the tenancy ends (Limitation Act 1980, HMRC). Right to Rent evidence is kept until 1 year after it ends (Home Office). The retention job removes them then.",
      },
      {
        label: "Approved applications",
        count: approvedCount,
        reason: "Part of the tenancy record, kept for 6 years after the tenancy ends.",
      },
      {
        label: "Landlord records",
        count: people.landlords.length,
        reason: "Landlord accounts, statements and payouts are kept for 6 years after the agreement ends (Limitation Act 1980, HMRC, client money rules).",
      },
      {
        label: "Complaints",
        count: complaintCount,
        reason: "Kept for 6 years after closing so the agency can answer the redress scheme or a claim.",
      },
    ].filter((r) => r.count > 0),
  };

  if (!apply) return plan;

  for (const doc of renterDocs) {
    await deletePrivateFile(doc.storageKey);
  }
  // neon-http has no interactive transactions; a batch runs as one transaction.
  const renterDocIds = renterDocs.map((d) => d.id);
  await db.batch([
    db.delete(renterDocuments).where(and(agencyEq(renterDocuments.agencyId), inArray(renterDocuments.id, renterDocIds.length ? renterDocIds : ["00000000-0000-0000-0000-000000000000"]))),
    db.delete(viewings).where(viewingWhere),
    db.delete(enquiries).where(enquiryWhere),
    db.delete(tenantApplications).where(applicationWhere),
    db.delete(renterInvites).where(renterInviteWhere),
    db.delete(landlordInvites).where(landlordInviteWhere),
    // Profiles, invites and documents go with the renter (ON DELETE CASCADE).
    db
      .delete(renters)
      .where(
        and(
          agencyEq(renters.agencyId),
          inArray(renters.id, renterIdsWithoutTenancy.length ? renterIdsWithoutTenancy : ["00000000-0000-0000-0000-000000000000"])
        )
      ),
  ]);
  return plan;
}
