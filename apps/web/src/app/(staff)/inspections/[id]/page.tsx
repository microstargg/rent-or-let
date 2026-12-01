import { requireStaffPage } from "@/lib/auth/server";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getInspectionById } from "@/lib/db/queries";
import { InspectionEditor } from "@/components/admin/inspection-editor";
import { Button } from "@/components/ui/button";
import { InspectionComparison } from "@/components/admin/inspection-comparison";
import { compareReports } from "@/lib/inspections/compare";
import { parseBaselineReport } from "@/lib/inspections/report";

export default async function AdminInspectionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireStaffPage();
  const { id } = await params;
  const row = await getInspectionById(id);
  if (!row) notFound();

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
      <Button asChild variant="ghost" size="sm" className="min-h-11 px-2">
        <Link href="/inspections">← Inspections</Link>
      </Button>
      <h1 className="mt-4 text-2xl font-bold capitalize">
        {row.inspection.type.replaceAll("_", " ")} inspection
      </h1>
      <p className="text-muted-foreground">{row.property.displayAddress}</p>
      {comparison && (
        <div className="mt-6">
          <InspectionComparison comparison={comparison} checkInDate={checkInDate} />
        </div>
      )}
      <div className="mt-6">
        <InspectionEditor
          inspectionId={row.inspection.id}
          initialMeta={row.inspection.meta}
          initialNotes={row.inspection.notes}
          initialSummary={row.inspection.summary}
          completed={Boolean(row.inspection.completedAt)}
        />
      </div>
    </div>
  );
}
