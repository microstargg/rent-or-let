import { NextResponse } from "next/server";
import { requireStaffSession, requireLandlordSession, requireRenterSession } from "@/lib/auth/server";
import { getInspectionForRenter } from "@/lib/db/queries/inspection-signoff";
import { getInspectionById, listInspections } from "@/lib/db/queries";
import { pdfResponse, renderInspectionPdf } from "@/lib/pdf/compliance-docs";
import { loadInspectionPhotos } from "@/lib/pdf/inspection-photos";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const row = await getInspectionById(id);
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const staff = await requireStaffSession();
  const landlord = staff ? null : await requireLandlordSession();
  const renter = staff || landlord ? null : await requireRenterSession();
  const allowed =
    Boolean(staff) ||
    Boolean(landlord && landlord.profile.profile.landlordId === row.property.landlordId) ||
    Boolean(renter && (await getInspectionForRenter(id, renter.profile.profile.renterId)));
  if (!allowed) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let compare: { type: string; completedAt?: Date | string | null; meta: unknown } | null = null;
  if (row.inspection.tenancyId && row.inspection.type !== "move_in") {
    const all = await listInspections(row.inspection.branchId);
    const moveIn = all.find(
      (i) =>
        i.inspection.tenancyId === row.inspection.tenancyId &&
        i.inspection.type === "move_in" &&
        i.inspection.completedAt
    );
    if (moveIn) {
      compare = {
        type: moveIn.inspection.type,
        completedAt: moveIn.inspection.completedAt,
        meta: moveIn.inspection.meta,
      };
    }
  }

  const pdf = renderInspectionPdf({
    type: row.inspection.type,
    propertyAddress: row.property.displayAddress,
    scheduledAt: row.inspection.scheduledAt,
    completedAt: row.inspection.completedAt,
    summary: row.inspection.summary,
    notes: row.inspection.notes,
    meta: row.inspection.meta,
    compare,
    photos: await loadInspectionPhotos(row.inspection.meta),
  });
  return pdfResponse(pdf, `inspection-${row.inspection.type}.pdf`);
}
