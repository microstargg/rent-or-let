/**
 * "What's new" release notes shown to agency staff at /updates.
 *
 * To announce a release, add an entry to the TOP of this list when you ship.
 * Staff see a "What's new" item in the notification bell until they open it.
 * Write for letting agents: plain English, what they can now do, and where to find it.
 */

export interface PlatformUpdateItem {
  title: string;
  body: string;
  /** Where to find it, in words staff will recognise (e.g. "Property page > Repairs tab"). */
  where?: string;
  /** Optional link to the place in the app. */
  href?: string;
}

export interface PlatformUpdateSection {
  heading: string;
  items: PlatformUpdateItem[];
}

export interface PlatformUpdate {
  /** Unique and sortable; use the release date, plus a suffix if two ship on one day. */
  id: string;
  /** YYYY-MM-DD */
  date: string;
  title: string;
  summary: string;
  sections: PlatformUpdateSection[];
}

export const PLATFORM_UPDATES: PlatformUpdate[] = [
  {
    id: "2026-11-30b",
    date: "2026-11-30",
    title: "Easier to read colours, and Reports has moved",
    summary: "Coloured rows and warnings are now easier to read, and Reports sits lower down the side menu.",
    sections: [
      {
        heading: "Tidy ups",
        items: [
          {
            title: "Clearer warning colours",
            body: "The Overdue row on the dashboard, and other coloured warnings, ticks and notes across the app, now use stronger text colours so they are easy to read, including on computers set to dark mode.",
            where: "Dashboard > Rent due today",
            href: "/",
          },
          {
            title: "Reports has moved",
            body: "Reports is now near the bottom of the side menu, just above Settings, so the things you use every day are at the top.",
            where: "Side menu > Reports",
            href: "/reports",
          },
        ],
      },
    ],
  },
  {
    id: "2026-11-30",
    date: "2026-11-30",
    title: "Repairs, portals and new time savers",
    summary:
      "A big one. Repairs are easier to run from start to finish, tenants and landlords can do more for themselves in their portals, and there are new tools for viewings, messaging, reports and your accounts.",
    sections: [
      {
        heading: "Repairs",
        items: [
          {
            title: "A clearer repair page",
            body: "Each repair now has a Next step box at the top that tells you what needs doing, and a Pick a contractor button that suggests the right trade for the job.",
            where: "Tickets > open any repair",
            href: "/tickets",
          },
          {
            title: "Contractors can reply by email",
            body: "Contractors get a job email they can reply to, to accept, give a date or say it's done. Their reply updates the repair for you. Tenants get an email when their repair moves on, and every email sent or received sits in the repair's Emails tab.",
            where: "Repair page > Emails tab",
          },
          {
            title: "Contractor insurance and Gas Safe checks",
            body: "Add a contractor's insurance and Gas Safe details with expiry dates. The contractors list shows who is up to date, you're warned before sending a job to someone whose insurance has lapsed (or a gas job to someone without Gas Safe), and the morning email lists anything about to expire.",
            where: "Contractors > open a contractor",
            href: "/contractors",
          },
          {
            title: "Planned maintenance",
            body: "Set up regular work such as gas safety checks, boiler services, EICRs, gutter clearing or routine inspections. When each one falls due, the job or inspection is created for you. Use the Planned filter on the jobs board to see them.",
            where: "Property page > Repairs tab",
            href: "/properties",
          },
          {
            title: "Review requests",
            body: "Optionally email tenants asking for a Google review after a repair is finished or a few weeks after they move in, never more than twice a year. This is off until you turn it on.",
            where: "Settings > Notifications",
            href: "/settings?section=notifications",
          },
        ],
      },
      {
        heading: "Tenant and landlord portals",
        items: [
          {
            title: "Documents for tenants",
            body: "Tenants can now download their signed tenancy agreement, gas safety, EICR, EPC, deposit details and How to Rent guide from their portal, so they stop asking for copies.",
          },
          {
            title: "Repair tips before reporting",
            body: "When a tenant reports a fault, they're shown simple checks first, like resetting the boiler or the trip switch. If that fixes it, no repair is raised. A gas smell goes straight to the emergency number.",
          },
          {
            title: "Landlords approve quotes online",
            body: "Landlords can see repairs waiting for them and approve or decline quotes from their portal, instead of you chasing them by phone. The repair shows whether they approved in the portal or by email.",
          },
          {
            title: "Install it like an app",
            body: "Tenants, landlords and your team can add Let Flow to their phone or desktop so it opens like an app. Look for the Install app button at the bottom of the page.",
          },
        ],
      },
      {
        heading: "Everyday tools",
        items: [
          {
            title: "Search everything with Ctrl+K",
            body: "Use the search bar above the menu, or press Ctrl+K (Cmd+K on a Mac) anywhere, to jump straight to a property, tenant, landlord, contractor, payment reference or repair number.",
          },
          {
            title: "Move-out checklist",
            body: "A step-by-step checklist for when a tenant leaves. Most steps tick themselves from what's already recorded, such as checkout done, keys back and deposit returned, with optional emails along the way.",
            where: "Tenancy page > Move in & out tab",
            href: "/tenancies",
          },
          {
            title: "Message tenants or landlords in bulk",
            body: "Send one email to all tenants, one property, a street, tenants in arrears or all landlords. Templates fill in each person's name and address, and every email is saved on their Emails tab.",
            where: "Renters or Landlords > Message",
            href: "/renters",
          },
          {
            title: "Reports",
            body: "Occupancy, empty homes, arrears by age, fee income by month, top landlords and repair times, all on one page.",
            where: "Reports, in the menu under Dashboard",
            href: "/reports",
          },
          {
            title: "Check-out vs check-in",
            body: "Checkout inspections now show everything that's got worse since check-in, side by side with the check-in photos, and the PDF report includes it too. Handy for deposit disputes.",
            where: "Inspections",
            href: "/inspections",
          },
        ],
      },
      {
        heading: "Lettings and accounts",
        items: [
          {
            title: "Bookable viewings",
            body: "Open viewing times on a property, such as three 20-minute slots or an open house, and people can book one themselves from your website. It goes straight into the diary with the usual confirmation and reminder.",
            where: "Property page > Viewings & keys tab",
            href: "/properties",
          },
          {
            title: "Applicant matching",
            body: "Record what applicants are looking for, and each property lists the people who'd suit it with a button to email them. Applicants who opt in are emailed about new matching homes automatically.",
            where: "Property page > Viewings & keys tab",
          },
          {
            title: "Xero and QuickBooks export",
            body: "Download your fee income as an invoice file ready to import into Xero or QuickBooks Online.",
            where: "Finance > Exports",
            href: "/finance/exports",
          },
        ],
      },
    ],
  },
];

export const LATEST_UPDATE: PlatformUpdate | undefined = PLATFORM_UPDATES[0];

/** Browser storage key for the newest update this person has opened. */
export const UPDATES_SEEN_KEY = "letflow:updates-seen";

export function featureCount(update: PlatformUpdate): number {
  return update.sections.reduce((n, s) => n + s.items.length, 0);
}

export function formatUpdateDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
