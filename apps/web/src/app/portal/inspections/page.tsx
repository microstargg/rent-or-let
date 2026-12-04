import Link from "next/link";
import { requireRenterSession } from "@/lib/auth/server";
import { listInspectionsForRenter } from "@/lib/db/queries/inspection-signoff";
import { AdminEmptyState, AdminPageHeader } from "@/components/admin/admin-page";
import { signoffLabel, signoffStatus } from "@/lib/inspections/signoff";
import { formatDate } from "@/lib/utils";

const TYPE_LABEL: Record<string, string> = { move_in: "Check-in report", interim: "Inspection report", move_out: "Check-out report" };

export default async function PortalInspectionsPage() {
  const ctx = await requireRenterSession();
  if (!ctx) return null;
  const rows = await listInspectionsForRenter(ctx.profile.profile.renterId);

  return (
    <div>
      <AdminPageHeader title="Inspection reports" description="The condition of your home, room by room, with photos." />
      <div className="mt-8 space-y-3">
        {rows.map(({ inspection, propertyAddress, signoff }) => {
          const status = signoffStatus(signoff);
          return (
            <Link key={inspection.id} href={`/portal/inspections/${inspection.id}`} className="block rounded-xl border bg-card p-4 hover:bg-muted/40">
              <p className="font-medium">{TYPE_LABEL[inspection.type] ?? "Inspection report"}</p>
              <p className="text-sm text-muted-foreground">
                {propertyAddress}
                {inspection.completedAt ? ` · ${formatDate(inspection.completedAt)}` : ""}
              </p>
              <p className={`mt-1 text-sm font-medium ${status.kind === "awaiting" ? "text-amber-800" : "text-green-800"}`}>
                {status.kind === "awaiting" ? `Please check and sign: ${status.daysLeft} day${status.daysLeft === 1 ? "" : "s"} left` : signoffLabel(status)}
              </p>
            </Link>
          );
        })}
        {!rows.length && <AdminEmptyState title="No reports yet" description="When your agent shares a check-in or inspection report, it appears here." />}
      </div>
    </div>
  );
}
