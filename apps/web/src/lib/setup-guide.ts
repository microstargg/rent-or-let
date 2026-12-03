import type { BranchSettings } from "@/lib/branch-settings";
import { inDemoAgency } from "@/lib/demo/server";
import {
  countLandlords,
  countProperties,
  getBranchWithSettings,
  listStaffInvites,
  listStaffProfiles,
} from "@/lib/db/queries";

/**
 * The first-week setup guide shown to agency admins on the dashboard.
 * Every step ticks itself off from real data, so there's nothing to mark by hand.
 */

export interface SetupStep {
  id: string;
  title: string;
  text: string;
  href: string;
  action: string;
  done: boolean;
}

export interface SetupGuideInput {
  settings: BranchSettings;
  branch: { address: string | null; phone: string | null };
  staffCount: number;
  pendingInvites: number;
  landlordCount: number;
  propertyCount: number;
}

const filled = (v: unknown) => typeof v === "string" && v.trim().length > 0;

export function buildSetupSteps(input: SetupGuideInput): SetupStep[] {
  const s = input.settings;
  return [
    {
      id: "agency",
      title: "Check your agency details",
      text: "Your branch address and phone number appear on agreements, statements and emails. Ask Let Flow support if anything is missing or wrong.",
      href: "/settings?section=agency",
      action: "Check details",
      done: filled(input.branch.address) && filled(input.branch.phone),
    },
    {
      id: "team",
      title: "Invite your team",
      text: "Add the people who work with you. Make someone an admin only if they need to change settings and money tools.",
      href: "/settings?section=team",
      action: "Invite people",
      done: input.staffCount > 1 || input.pendingInvites > 0,
    },
    {
      id: "client-account",
      title: "Add your client account",
      text: "The bank details tenants pay rent into. They're shown to tenants for standing orders.",
      href: "/settings?section=money",
      action: "Add bank details",
      done: filled(s.client_account_name) && filled(s.client_account_sort_code) && filled(s.client_account_number),
    },
    {
      id: "fees",
      title: "Set your default management fee",
      text: "The % you charge landlords, plus VAT and late rent interest. Landlords can still have their own rate. Press Save even if 10% is right.",
      href: "/settings?section=money",
      action: "Set fees",
      done: typeof s.management_fee_percent === "number",
    },
    {
      id: "redress",
      title: "Add your redress scheme",
      text: "Your TPO or PRS membership number. It goes on agreements and is checked before you advertise.",
      href: "/settings?section=compliance",
      action: "Add scheme",
      done: filled(s.redress_scheme) && filled(s.redress_member_number),
    },
    {
      id: "landlord",
      title: "Add your first landlord",
      text: "Then you can invite them to their portal to see statements and certificates.",
      href: "/landlords",
      action: "Add landlord",
      done: input.landlordCount > 0,
    },
    {
      id: "property",
      title: "Add your first property",
      text: "Link it to its landlord, then add certificates and a tenancy.",
      href: "/properties/new",
      action: "Add property",
      done: input.propertyCount > 0,
    },
  ];
}

/** Loads the guide for the current agency. Server only. */
export async function loadSetupGuide(branchId: string) {
  const [branch, staff, invites, landlordCount, propertyCount] = await Promise.all([
    getBranchWithSettings(branchId),
    listStaffProfiles(),
    listStaffInvites(),
    countLandlords(),
    countProperties(),
  ]);
  const settings = branch?.settings ?? {};
  const steps = buildSetupSteps({
    settings,
    branch: { address: branch?.address ?? null, phone: branch?.phone ?? null },
    staffCount: staff.length,
    pendingInvites: invites.length,
    landlordCount,
    propertyCount,
  });
  const done = steps.filter((s) => s.done).length;
  return {
    // Never on the public demo: it's reset nightly and visitors shouldn't see a setup to-do list.
    hidden: inDemoAgency(),
    steps,
    done,
    complete: done === steps.length,
    dismissed: settings.setup_guide_dismissed === true,
  };
}

/** The step titles as a plain-text list, for the admin's invite email. */
export function setupGuideEmailSteps(): string {
  return buildSetupSteps({
    settings: {},
    branch: { address: null, phone: null },
    staffCount: 0,
    pendingInvites: 0,
    landlordCount: 0,
    propertyCount: 0,
  })
    .map((s, i) => `${i + 1}. ${s.title}`)
    .join("\n");
}
