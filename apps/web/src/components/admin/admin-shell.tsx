"use client";

import Link from "next/link";
import { useTenant } from "@repo/config";
import { AdminNav } from "@/components/admin/admin-nav";
import { AdminSignOut } from "@/components/admin/admin-sign-out";
import { NotificationBell } from "@/components/admin/notification-bell";
import { SidebarShell } from "@/components/layout/sidebar-shell";
import { InstallAppButton } from "@/components/layout/install-app-button";
import { GlobalSearchDialog, GlobalSearchTrigger } from "@/components/admin/global-search";
import { Button } from "@/components/ui/button";
import { openCookieSettings } from "@/components/compliance/cookie-consent";

export function AdminShell({
  email,
  showWebsite,
  areas,
  children,
}: {
  email: string;
  /** Paid website editor switched on for this agency. */
  showWebsite?: boolean;
  /** What this person can open; see lib/staff-access.ts. */
  areas: { finance: boolean; website: boolean; isAdmin: boolean };
  children: React.ReactNode;
}) {
  const { shortName, productName } = useTenant();

  return (
    <SidebarShell
      title={`${shortName} Admin`}
      subtitle={productName}
      homeHref="/"
      mobileSubtitle="Operations & portfolio"
      headerAction={<NotificationBell />}
      mobileHeaderAction={
        <>
          <GlobalSearchTrigger variant="icon" />
          <NotificationBell align="right" />
        </>
      }
      mobileAction={
        <Button asChild variant="secondary" size="sm" className="h-11 shrink-0 px-3">
          <Link href="/jobs/board">Jobs</Link>
        </Button>
      }
      footer={
        <>
          <p className="truncate text-xs text-muted-foreground">{email}</p>
          <div className="flex items-center gap-3" data-staff-shell>
            <AdminSignOut />
            <Link href="/updates" className="mt-1 text-xs text-muted-foreground hover:text-foreground">
              What&apos;s new
            </Link>
            <button
              type="button"
              onClick={openCookieSettings}
              className="mt-1 text-xs text-muted-foreground hover:text-foreground"
            >
              Cookie settings
            </button>
          </div>
          <InstallAppButton />
        </>
      }
      renderNav={(onNavigate) => (
        <>
          <GlobalSearchTrigger variant="bar" />
          <AdminNav
            onNavigate={onNavigate}
            showWebsite={showWebsite}
            finance={areas.finance}
            website={areas.website}
            isAdmin={areas.isAdmin}
          />
        </>
      )}
    >
      {children}
      <GlobalSearchDialog />
    </SidebarShell>
  );
}
