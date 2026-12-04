import { requireStaffPage } from "@/lib/auth/server";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getBranchWithSettings, getInspectionById } from "@/lib/db/queries";
import { InspectionApp } from "@/components/inspections/inspection-app";
import { InspectionComparison } from "@/components/admin/inspection-comparison";
import { compareReports } from "@/lib/inspections/compare";
import { DEFAULT_INSPECTION_PHRASES, parseBaselineReport } from "@/lib/inspections/report";
import { getInspectionPhrases } from "@/lib/branch-settings";
import { parseSignoff } from "@/lib/inspections/signoff";
import { listTenancyContacts } from "@/lib/db/queries/tenancy";

export const dynamic = "force-dynamic";

const TYPE_LABEL: Record<string, string> = { move_in: "Check-in", interim: "Inspection", move_out: "Check-out" };

export default async function AdminInspectionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireStaffPage();
  const { id } = await params;
  const row = await getInspectionById(id);
  if (!row) notFound();
  const branch = await getBranchWithSettings(row.inspection.branchId);
  const phrases = getInspectionPhrases(branch?.settings ?? {}, DEFAULT_INSPECTION_PHRASES);
  const contacts = row.inspection.tenancyId ? (await listTenancyContacts(row.inspection.tenancyId)).contacts : [];

  // Checkout and interim visits: show what changed since the check-in.
  let comparison: ReturnType<typeof compareReports> | null = null;
  let checkInDate: string | null = null;
  if (row.inspection.type !== "move_in") {
    const meta = (row.inspection.meta ?? {}) as Record<string, unknown>;
    const baseline = parseBaselineReport(meta);
    if (baseline) {
      comparison = compareReports({ report: baseline }, row.inspection.meta);
      const baseId = typeof meta.baseline_inspection_id === "string" ? meta.baseline_inspection_id : null;
      const base = baseId ? await getInspectionById(baseId) : null;
      const when = base?.inspection.completedAt ?? base?.inspection.scheduledAt ?? null;
      checkInDate = when ? new Date(when).toISOString().slice(0, 10) : null;
    }
  }

  return (
    <div>
      <div className="mx-auto max-w-2xl">
        <Link href="/inspections" className="inline-flex min-h-10 items-center text-sm font-medium text-muted-foreground hover:text-foreground">
          ← Inspections
        </Link>
        <h1 className="text-xl font-bold">
          {TYPE_LABEL[row.inspection.type] ?? row.inspection.type.replaceAll("_", " ")}
          <span className="font-normal text-muted-foreground"> · {row.property.displayAddress}</span>
        </h1>
      </div>
      <div className="mt-4">
        <InspectionApp
          inspectionId={row.inspection.id}
          initialMeta={row.inspection.meta}
          initialNotes={row.inspection.notes}
          initialSummary={row.inspection.summary}
          completed={Boolean(row.inspection.completedAt)}
          renderedAt={Date.now()}
          phrases={phrases}
          type={row.inspection.type}
          signoff={parseSignoff(row.inspection.meta)}
          tenants={contacts.map((c) => ({ renterId: c.renterId, name: c.fullName }))}
          hasTenancy={Boolean(row.inspection.tenancyId)}
          comparison={
            comparison ? (
              <details className="rounded-xl border">
                <summary className="flex min-h-12 cursor-pointer items-center px-3 text-sm font-semibold">
                  Changes since check-in ({comparison.worse.length} worse)
                </summary>
                <div className="p-2">
                  <InspectionComparison comparison={comparison} checkInDate={checkInDate} />
                </div>
              </details>
            ) : undefined
          }
        />
      </div>
    </div>
  );
}
