import { and, desc, eq, inArray, isNotNull, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { agencyEq, ensureAgency } from "@/lib/db/agency-scope";
import { complianceItems, documents, tenancyAgreements } from "@/lib/db/schema";
import { complianceLabel } from "@/lib/portal-format";

/**
 * Compliance records a tenant is entitled to see for their home. Right to rent
 * checks and alarm tests are the agency's own records, so they stay out.
 */
export const TENANT_VISIBLE_COMPLIANCE = [
  "gas_safety",
  "eicr",
  "epc",
  "deposit_pi",
  "rra_info_sheet",
  "written_terms",
  "hmo_licence",
  "selective_licence",
  "additional_licence",
] as const;

export interface TenantDocument {
  key: string;
  title: string;
  detail: string | null;
  href: string;
}

/**
 * Documents for one tenancy: the signed agreement plus the latest certificate of
 * each kind that has a file. Links go through /api/portal/documents so each
 * download is checked against the signed-in renter.
 */
export async function listTenantDocuments(tenancy: { id: string; propertyId: string }): Promise<TenantDocument[]> {
  await ensureAgency();
  const [agreements, certs] = await Promise.all([
    db
      .select({ id: tenancyAgreements.id, completedAt: tenancyAgreements.completedAt })
      .from(tenancyAgreements)
      .where(
        and(
          eq(tenancyAgreements.tenancyId, tenancy.id),
          eq(tenancyAgreements.status, "completed"),
          agencyEq(tenancyAgreements.agencyId)
        )
      )
      .orderBy(desc(tenancyAgreements.completedAt)),
    db
      .select({
        type: complianceItems.type,
        issuedAt: complianceItems.issuedAt,
        expiresAt: complianceItems.expiresAt,
        documentId: complianceItems.documentId,
        updatedAt: complianceItems.updatedAt,
      })
      .from(complianceItems)
      .innerJoin(documents, eq(complianceItems.documentId, documents.id))
      .where(
        and(
          agencyEq(complianceItems.agencyId),
          isNotNull(complianceItems.documentId),
          inArray(complianceItems.type, [...TENANT_VISIBLE_COMPLIANCE]),
          or(
            eq(complianceItems.tenancyId, tenancy.id),
            and(eq(complianceItems.propertyId, tenancy.propertyId), isNotNull(documents.url))
          )
        )
      )
      .orderBy(desc(complianceItems.expiresAt), desc(complianceItems.updatedAt)),
  ]);

  const out: TenantDocument[] = [];
  const latest = agreements[0];
  if (latest) {
    out.push({
      key: `agreement:${latest.id}`,
      title: "Tenancy agreement (signed)",
      detail: latest.completedAt ? `Signed ${formatDay(latest.completedAt)}` : null,
      href: `/api/portal/documents/agreement/${latest.id}`,
    });
  }
  const seen = new Set<string>();
  for (const c of certs) {
    if (!c.documentId || seen.has(c.type)) continue;
    seen.add(c.type);
    const parts = [];
    if (c.issuedAt) parts.push(`issued ${formatDay(c.issuedAt)}`);
    if (c.expiresAt) parts.push(`valid until ${formatDay(c.expiresAt)}`);
    out.push({
      key: `cert:${c.type}`,
      title: complianceLabel(c.type),
      detail: parts.length ? capitalise(parts.join(", ")) : null,
      href: `/api/portal/documents/${c.documentId}`,
    });
  }
  return out;
}

/** True when this compliance document belongs to the tenancy or its property and is tenant-visible. */
export async function tenantCanOpenDocument(
  documentId: string,
  tenancy: { id: string; propertyId: string }
): Promise<string | null> {
  await ensureAgency();
  const [row] = await db
    .select({ url: documents.url })
    .from(complianceItems)
    .innerJoin(documents, eq(complianceItems.documentId, documents.id))
    .where(
      and(
        eq(documents.id, documentId),
        agencyEq(complianceItems.agencyId),
        inArray(complianceItems.type, [...TENANT_VISIBLE_COMPLIANCE]),
        or(eq(complianceItems.tenancyId, tenancy.id), eq(complianceItems.propertyId, tenancy.propertyId))
      )
    )
    .limit(1);
  if (!row?.url || row.url.startsWith("#")) return null;
  return row.url;
}

function formatDay(d: Date | string): string {
  return new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
