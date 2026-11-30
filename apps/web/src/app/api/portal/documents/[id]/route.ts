import { NextResponse } from "next/server";
import { requireRenterSession } from "@/lib/auth/server";
import { getActiveTenancyForRenter } from "@/lib/db/queries";
import { tenantCanOpenDocument } from "@/lib/portal/tenant-documents";

/** Opens a certificate for the signed-in tenant's current home only. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireRenterSession();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const { renterId, branchId } = ctx.profile.profile;
  const tenancy = await getActiveTenancyForRenter(renterId, branchId);
  if (!tenancy) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const url = await tenantCanOpenDocument(id, tenancy);
  if (!url) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.redirect(new URL(url, request.url));
}
