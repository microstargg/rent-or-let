import { redirect } from "next/navigation";
import { auth, requireStaffSession, requireLandlordSession } from "@/lib/auth/server";
import { AdminShell } from "@/components/admin/admin-shell";
import { PendingInspectionSync } from "@/components/inspections/pending-inspection-sync";
import { ensureAgencyMembershipSchema, ensureJobInvoiceSchema } from "@/lib/db/ensure-schema";
import { isWebsiteEditorEnabled } from "@/lib/db/queries/website";
import { getStaffProfileById } from "@/lib/db/queries";
import { staffAreasFor } from "@/lib/staff-access";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireStaffSession();
  if (!session) {
    const { data: authSession } = await auth.getSession();
    if (authSession?.user) {
      const landlord = await requireLandlordSession();
      if (landlord) redirect("/landlord-portal");
      redirect("/login?error=no-staff-access");
    }
    redirect("/login");
  }

  try {
    await Promise.all([ensureAgencyMembershipSchema(), ensureJobInvoiceSchema()]);
  } catch (err) {
    console.error("[admin] failed to apply job invoice schema", err);
  }

  const [showWebsite, me] = await Promise.all([isWebsiteEditorEnabled(), getStaffProfileById(session.user.id)]);
  const areas = { ...staffAreasFor(me), isAdmin: me?.role === "admin" };

  return (
    <AdminShell email={session.user.email} showWebsite={showWebsite} areas={areas}>
      <PendingInspectionSync />
      {children}
    </AdminShell>
  );
}
