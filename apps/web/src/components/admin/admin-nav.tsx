"use client";

import {
  CalendarCheck,
  Building2,
  Inbox,
  FileText,
  AlertCircle,
  RefreshCw,
  LayoutDashboard,
  BarChart3,
  Users,
  UserCircle,
  KeyRound,
  Receipt,
  Wrench,
  Settings,
  Scale,
  ClipboardList,
  Banknote,
  AlertTriangle,
  ShieldCheck,
  Camera,
  PawPrint,
  HardHat,
  Globe,
} from "lucide-react";
import { SidebarNav, type SidebarNavSection } from "@/components/layout/sidebar-nav";

const navSections: SidebarNavSection[] = [
  {
    items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard, match: "exact" },
    ],
  },
  {
    label: "Portfolio",
    items: [
      { href: "/properties", label: "Properties", icon: Building2 },
      { href: "/landlords", label: "Landlords", icon: Users },
      { href: "/renters", label: "Renters", icon: UserCircle },
      { href: "/tenancies", label: "Tenancies", icon: KeyRound },
    ],
  },
  {
    label: "Finance",
    items: [
      { href: "/finance/month-end", label: "Month end", icon: CalendarCheck },
      { href: "/finance/invoices", label: "Invoices", icon: Receipt },
      { href: "/finance/arrears", label: "Balances", icon: AlertTriangle },
      { href: "/finance/exceptions", label: "Exceptions", icon: Scale },
      { href: "/finance/statements", label: "Statements", icon: ClipboardList },
      { href: "/finance/payouts", label: "Payouts", icon: Banknote },
    ],
  },
  {
    label: "Compliance",
    items: [
      { href: "/compliance", label: "Certificates", icon: ShieldCheck },
      { href: "/lifecycle", label: "Deposits & notices", icon: FileText },
      { href: "/pets", label: "Pet requests", icon: PawPrint },
    ],
  },
  {
    label: "Lettings",
    items: [
      { href: "/enquiries", label: "Enquiries", icon: Inbox },
      { href: "/applications", label: "Applications", icon: FileText },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/tickets", label: "Tickets", icon: Wrench },
      { href: "/jobs/board", label: "Jobs board", icon: ClipboardList },
      { href: "/contractors", label: "Contractors", icon: HardHat },
      { href: "/inspections", label: "Inspections", icon: Camera },
      { href: "/complaints", label: "Complaints", icon: AlertCircle },
      { href: "/portals", label: "Portal sync", icon: RefreshCw },
    ],
  },
  {
    label: "System",
    items: [
      { href: "/reports", label: "Reports", icon: BarChart3 },
      { href: "/settings", label: "Settings", icon: Settings },
    ],
  },
];

/** Shown only when Let Flow has switched on the website editor for this agency. */
const websiteItem = { href: "/website", label: "Website", icon: Globe };

export function AdminNav({
  onNavigate,
  showWebsite,
  finance = true,
  website = true,
  isAdmin = true,
}: {
  onNavigate?: () => void;
  showWebsite?: boolean;
  /** This person has Finance access (finance pages and Reports). */
  finance?: boolean;
  /** This person has Website access. */
  website?: boolean;
  /** Settings is admin-only; other staff get their own notification settings. */
  isAdmin?: boolean;
}) {
  const sections = navSections
    .filter((section) => finance || section.label !== "Finance")
    .map((section) => {
      let items = section.items;
      if (section.label === "Lettings" && showWebsite && website) items = [...items, websiteItem];
      if (!finance) items = items.filter((i) => i.href !== "/reports");
      if (!isAdmin) {
        items = items.map((i) =>
          i.href === "/settings" ? { ...i, href: "/settings/notifications", label: "My notifications" } : i
        );
      }
      return items === section.items ? section : { ...section, items };
    })
    .filter((section) => section.items.length > 0);
  return <SidebarNav sections={sections} onNavigate={onNavigate} />;
}
