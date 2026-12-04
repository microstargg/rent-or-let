import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRenterSession } from "@/lib/auth/server";
import { getInspectionForRenter } from "@/lib/db/queries/inspection-signoff";
import { parseInspectionReport } from "@/lib/inspections/report";
import { TenantReportReview } from "@/components/portal/tenant-report-review";

const TYPE_LABEL: Record<string, string> = { move_in: "Check-in report", interim: "Inspection report", move_out: "Check-out report" };

export default async function PortalInspectionPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireRenterSession();
  if (!ctx) return null;
  const { id } = await params;
  const row = await getInspectionForRenter(id, ctx.profile.profile.renterId);
  if (!row) notFound();
  const report = parseInspectionReport(row.inspection.meta);
  const renterId = ctx.profile.profile.renterId;
  // Tenants see their own comments and the agent's decisions on them.
  const comments = row.signoff.comments.filter((c) => c.renterId === renterId);

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/portal/inspections" className="inline-flex min-h-10 items-center text-sm text-muted-foreground hover:text-foreground">
        ← Inspection reports
      </Link>
      <h1 className="text-2xl font-bold">{TYPE_LABEL[row.inspection.type] ?? "Inspection report"}</h1>
      <p className="text-muted-foreground">
        {row.propertyAddress}
        {row.inspection.completedAt ? ` · ${new Date(row.inspection.completedAt).toLocaleDateString("en-GB")}` : ""}
      </p>
      <TenantReportReview
        inspectionId={id}
        report={report}
        summary={row.inspection.summary}
        signoff={{ ...row.signoff, comments }}
        renterId={renterId}
        defaultName={`${ctx.profile.renter.firstName} ${ctx.profile.renter.lastName}`.trim()}
      />
    </div>
  );
}
