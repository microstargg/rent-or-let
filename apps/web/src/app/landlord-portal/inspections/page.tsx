import { requireLandlordSession } from "@/lib/auth/server";
import { listInspectionsForLandlord } from "@/lib/db/queries";
import { AdminEmptyState, AdminPageHeader, StatusBadge } from "@/components/admin/admin-page";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";
import { flaggedItems, parseInspectionReport } from "@/lib/inspections/report";
import { parseSignoff, signoffLabel, signoffStatus } from "@/lib/inspections/signoff";

export default async function LandlordInspectionsPage() {
  const ctx = await requireLandlordSession();
  if (!ctx) return null;
  const rows = await listInspectionsForLandlord(ctx.profile.profile.landlordId);

  return (
    <div>
      <AdminPageHeader title="Inspections" description="Scheduled visits and completed reports" />
      <div className="mt-8 space-y-3">
        {rows.map(({ inspection, propertyAddress }) => (
          <div key={inspection.id} className="rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-medium">{propertyAddress}</p>
                <p className="text-sm capitalize text-muted-foreground">
                  {inspection.type.replaceAll("_", " ")}
                  {inspection.scheduledAt ? ` · ${formatDate(inspection.scheduledAt)}` : ""}
                </p>
              </div>
              <StatusBadge
                status={inspection.completedAt ? "completed" : "scheduled"}
                tone={inspection.completedAt ? "success" : "warning"}
              />
            </div>
            {inspection.completedAt && (() => {
              const report = parseInspectionReport(inspection.meta);
              const issues = flaggedItems(report).filter((f) => f.flag.type !== "note");
              const signoff = parseSignoff(inspection.meta);
              const shared = signoff.review || signoff.signatures.length;
              return (
                <>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {issues.length ? `${issues.length} issue${issues.length === 1 ? "" : "s"} found` : "No issues flagged"}
                    {issues.some((i) => i.flag.ticketId) ? " · repairs raised" : ""}
                    {shared ? ` · ${signoffLabel(signoffStatus(signoff))}` : ""}
                  </p>
                  <Button asChild size="sm" variant="outline" className="mt-3">
                    <a href={`/api/inspections/${inspection.id}/pdf`}>Download report</a>
                  </Button>
                </>
              );
            })()}
          </div>
        ))}
        {!rows.length && (
          <AdminEmptyState
            title="No inspections yet"
            description="Inspection visits booked by your agent will appear here."
          />
        )}
      </div>
    </div>
  );
}
