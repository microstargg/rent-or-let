import { NextResponse } from "next/server";
import { requireStaffSession, requireLandlordSession } from "@/lib/auth/server";
import { getStaffProfileById } from "@/lib/db/queries";
import { hasStaffArea } from "@/lib/staff-access";
import { statementTotalsForDownload } from "@/lib/db/queries/landlord-finance";
import {
  contentDispositionAttachment,
  renderLandlordStatementPdf,
  statementDownloadFilename,
  statementPropertyAddress,
} from "@/lib/pdf/landlord-statement";

interface StatementDownloadRow {
  statement: {
    id?: string;
    branchId: string;
    landlordId: string;
    periodFrom: string;
    periodTo: string;
    propertyId?: string | null;
    totals: unknown;
    issuedAt: Date | string | null;
  };
  firstName: string;
  lastName: string;
}

export async function authorizeStatementDownload(row: {
  landlordId: string;
}): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  const staff = await requireStaffSession();
  if (staff) {
    // Landlord statements are Finance; staff without it are told why.
    const me = await getStaffProfileById(staff.user.id);
    if (hasStaffArea(me, "finance")) return { ok: true };
    return {
      ok: false,
      response: NextResponse.json(
        { error: "You don't have Finance access. Ask an agency admin to turn it on." },
        { status: 403 }
      ),
    };
  }

  const landlord = await requireLandlordSession();
  if (landlord?.profile.profile.landlordId === row.landlordId) return { ok: true };

  return {
    ok: false,
    response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
  };
}

export async function landlordStatementPdfResponse(
  row: StatementDownloadRow
): Promise<NextResponse> {
  const landlordName = `${row.firstName} ${row.lastName}`.trim();
  const totals = await statementTotalsForDownload(row.statement);
  const propertyAddress = statementPropertyAddress(row.statement);
  const pdf = renderLandlordStatementPdf({
    landlordName,
    propertyAddress,
    periodFrom: row.statement.periodFrom,
    periodTo: row.statement.periodTo,
    totals,
    issuedAt: row.statement.issuedAt,
  });
  const filename = statementDownloadFilename(
    landlordName,
    row.statement.periodFrom,
    row.statement.periodTo,
    propertyAddress
  );
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": contentDispositionAttachment(filename),
      "Cache-Control": "private, no-store",
    },
  });
}
