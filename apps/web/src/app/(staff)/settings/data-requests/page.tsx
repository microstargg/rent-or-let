import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStaffPage, requireStaffSession } from "@/lib/auth/server";
import { getStaffProfileById } from "@/lib/db/queries";
import { AdminPageHeader } from "@/components/admin/admin-page";
import { DataRequestsClient } from "@/components/admin/data-requests-client";

export default async function DataRequestsPage() {
  await requireStaffPage();
  const session = await requireStaffSession();
  if (!session) redirect("/login");
  const me = await getStaffProfileById(session.user.id);

  return (
    <div>
      <AdminPageHeader
        title="Data requests"
        description="When someone asks for a copy of their personal data, or for it to be deleted, you have one month to reply."
      />
      <p className="mt-4 text-sm">
        <Link href="/settings?section=compliance" className="text-muted-foreground hover:text-foreground">
          ← Agency settings
        </Link>
      </p>
      <div className="mt-6 max-w-2xl space-y-4">
        {me?.role === "admin" ? (
          <DataRequestsClient />
        ) : (
          <p className="rounded-lg border bg-card p-4 text-sm">
            Only agency admins can export or erase someone&apos;s data. Ask an admin to handle this request, and log the
            date it came in so the one-month deadline isn&apos;t missed.
          </p>
        )}
        <div className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">Before you reply</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>The month starts the day the request arrives, by any route: email, phone, letter or a portal message.</li>
            <li>Only ask for ID if you aren&apos;t sure who they are.</li>
            <li>Check paper files, inboxes and phones too. This page only covers what is in Let Flow.</li>
            <li>Black out other people&apos;s details (other tenants, landlords, staff) before sending the export.</li>
            <li>Tell them they can complain to the ICO at ico.org.uk if they&apos;re unhappy with your reply.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
