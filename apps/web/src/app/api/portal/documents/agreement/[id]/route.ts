import { NextResponse } from "next/server";
import { requireRenterSession } from "@/lib/auth/server";
import { getActiveTenancyForRenter } from "@/lib/db/queries";
import { getAgreementWithSignatures } from "@/lib/db/queries/tenancy";
import { listAgreementEvents, toEventLines } from "@/lib/db/queries/agreement-signing";
import { renderAgreementPdf, type AgreementTerms } from "@/lib/tenancy/agreement";
import { pdfResponse } from "@/lib/pdf/compliance-docs";
import { readPrivateFile } from "@/lib/storage/private-files";

/** The signed agreement for the signed-in tenant's current tenancy. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireRenterSession();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const { renterId, branchId } = ctx.profile.profile;
  const tenancy = await getActiveTenancyForRenter(renterId, branchId);
  const data = await getAgreementWithSignatures(id);
  if (!tenancy || !data || data.agreement.tenancyId !== tenancy.id || data.agreement.status !== "completed") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (data.agreement.signedPdfKey) {
    const stored = await readPrivateFile(data.agreement.signedPdfKey);
    if (stored) return pdfResponse(stored.bytes, "tenancy-agreement-signed.pdf");
  }
  const pdf = renderAgreementPdf(data.agreement.terms as AgreementTerms, {
    hash: data.agreement.termsHash,
    signatures: data.signatures,
    events: toEventLines(await listAgreementEvents([id])),
  });
  return pdfResponse(pdf, "tenancy-agreement.pdf");
}
