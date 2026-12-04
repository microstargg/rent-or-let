import { redirect } from "next/navigation";
import { auth, requireStaffSession, requireLandlordSession } from "@/lib/auth/server";
import { AdminShell } from "@/components/admin/admin-shell";
import { PendingInspectionSync } from "@/components/inspections/pending-inspection-sync";
import { ensureAgencyMembershipSchema, ensureJobInvoiceSchema } from "@/lib/db/ensure-schema";
import { isWebsiteEditorEnabled } from "@/lib/db/queries/website";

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

  const showWebsite = await isWebsiteEditorEnabled();

  return (
    <AdminShell email={session.user.email} showWebsite={showWebsite}>
      <PendingInspectionSync />
      {children}
    </AdminShell>
  );
}
