import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { requireLandlordSession, requireRenterSession, requireStaffSession } from "@/lib/auth/server";
import { db } from "@/lib/db";
import { agencyEq } from "@/lib/db/agency-scope";
import { inspections, properties, tickets } from "@/lib/db/schema";
import { getActiveTenancyForRenter, getTicketForRenter } from "@/lib/db/queries";
import { tenantCanOpenDocument } from "@/lib/portal/tenant-documents";
import { privateFileResponse, readPrivateFile } from "@/lib/storage/private-files";
import { getPrivateDocument } from "@/lib/storage/uploads";
import { getInspectionForRenter } from "@/lib/db/queries/inspection-signoff";

export const dynamic = "force-dynamic";

/** Landlord of the property the document belongs to (directly, via a repair or an inspection). */
async function propertyLandlordId(entityType: string, entityId: string): Promise<string | null> {
  if (entityType === "property") {
    const [row] = await db
      .select({ landlordId: properties.landlordId })
      .from(properties)
      .where(and(eq(properties.id, entityId), agencyEq(properties.agencyId)))
      .limit(1);
    return row?.landlordId ?? null;
  }
  if (entityType === "ticket") {
    const [row] = await db
      .select({ landlordId: properties.landlordId })
      .from(tickets)
      .innerJoin(properties, eq(tickets.propertyId, properties.id))
      .where(and(eq(tickets.id, entityId), agencyEq(tickets.agencyId)))
      .limit(1);
    return row?.landlordId ?? null;
  }
  if (entityType === "inspection") {
    const [row] = await db
      .select({ landlordId: properties.landlordId })
      .from(inspections)
      .innerJoin(properties, eq(inspections.propertyId, properties.id))
      .where(and(eq(inspections.id, entityId), agencyEq(inspections.agencyId)))
      .limit(1);
    return row?.landlordId ?? null;
  }
  return null;
}

async function mayOpen(doc: { id: string; entityType: string; entityId: string }): Promise<boolean> {
  if (await requireStaffSession()) return true;

  const landlord = await requireLandlordSession();
  if (landlord) {
    const owner = await propertyLandlordId(doc.entityType, doc.entityId);
    return Boolean(owner && owner === landlord.profile.profile.landlordId);
  }

  const renter = await requireRenterSession();
  if (renter) {
    const { renterId, branchId } = renter.profile.profile;
    if (doc.entityType === "ticket") {
      return Boolean(await getTicketForRenter(doc.entityId, branchId, renterId));
    }
    if (doc.entityType === "inspection") {
      // Photos on a report shared with this tenant for review.
      return Boolean(await getInspectionForRenter(doc.entityId, renterId));
    }
    const tenancy = await getActiveTenancyForRenter(renterId, branchId);
    return Boolean(tenancy && (await tenantCanOpenDocument(doc.id, tenancy)));
  }
  return false;
}

/** Serves a private certificate, photo or file to someone allowed to see it. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const doc = await getPrivateDocument(id);
  const key = (doc?.meta as { storage_key?: string } | null)?.storage_key;
  if (!doc || !key) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(await mayOpen(doc))) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const file = await readPrivateFile(key);
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return privateFileResponse(file, doc.filename || "document");
}
