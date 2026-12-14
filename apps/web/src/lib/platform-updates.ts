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
    id: "2026-12-14b",
    date: "2026-12-14",
    title: "Simpler tickets and jobs",
    summary: "Tickets say what's wrong; jobs say who's fixing it. The Jobs page now works on your phone, and every contractor job gets checked before it closes.",
    sections: [
      {
        heading: "Jobs, on your phone",
        items: [
          {
            title: "Mine, Everyone and Not assigned",
            body: "The Jobs page lists your jobs and tasks in order: To check, Needs sorting, Today, Coming up and Waiting. Tap a job for a short screen with a map link, the tenant's number, the problem and its photos.",
            where: "Jobs",
            href: "/jobs/board",
          },
          {
            title: "Staff or contractor",
            body: "When you give out a job, choose a member of staff to do it, or a contractor. A contractor job always has someone in the office overseeing it. Staff mark their own jobs done with a note and a photo.",
          },
          {
            title: "Check before it closes",
            body: "When a contractor replies that the job is done, it moves to To check for whoever is overseeing it, and shows in their morning email. Look at the photos and invoice, then tap Checked, or Not done to send it back to the contractor.",
          },
        ],
      },
      {
        heading: "Tickets",
        items: [
          {
            title: "Status takes care of itself",
            body: "A ticket is Open, In progress, To check or Closed, worked out from its jobs. It closes on its own when the last job is done, and the tenant gets a \"fixed\" email. If they reply, the ticket reopens.",
            where: "Tickets",
            href: "/tickets",
          },
          {
            title: "See what needs you",
            body: "The Tickets list starts on Needs you, and shows each ticket's next step and where it came from (tenant portal, phone, inspection, planned work).",
            where: "Tickets",
            href: "/tickets",
          },
          {
            title: "Ticket and job in one go",
            body: "When you log a phone call as a new ticket, tick \"Give out the job now\" to send it to a contractor or a member of staff straight away.",
          },
        ],
      },
    ],
  },
  {
    id: "2026-12-14",
    date: "2026-12-14",
    title: "Faster bank statement imports",
    summary: "Upload the file your bank gives you, as it is, or just email it in.",
    sections: [
      {
        heading: "New",
        items: [
          {
            title: "Pick your bank",
            body: "Month end now has a client account card. Choose which bank it's with and Let Flow shows that bank's own steps for downloading transactions, the last statement balance, and how many lines are left to sort out. If you upload a file that looks like it came from a different bank, you'll be told.",
            where: "Finance > Month end, step 1",
            href: "/finance/month-end",
          },
          {
            title: "Reads your bank's own files",
            body: "Statement uploads now understand the downloads from NatWest and RBS Bankline, Lloyds, Barclays, HSBC, Santander, Nationwide, Metro, Starling, Tide, Monzo and Revolut, plus OFX, SWIFT MT940 and camt.053 files. No more fixing column names first. After an upload you'll see what the file was read as and its closing balance. There's a short guide to finding the download in each bank.",
            where: "Finance > Month end, step 1",
            href: "/finance/month-end",
          },
          {
            title: "Email statements in",
            body: "Get a private address for your agency and email the statement file to it from your work email. It's imported just like an upload, and you get a reply saying what was matched. Only staff with Finance access can use it.",
            where: "Finance > Month end, step 1",
            href: "/finance/month-end",
          },
          {
            title: "Matching rules",
            body: "For money that never has the right reference, like Universal Credit or a parent paying, tick \"Next time, match payments that say...\" when you match it on Exceptions. From then on it goes straight to that tenant's rent. You can see and delete rules at the bottom of Exceptions.",
            where: "Finance > Exceptions",
            href: "/finance/exceptions",
          },
        ],
      },
    ],
  },
  {
    id: "2026-12-10",
    date: "2026-12-10",
    title: "Choose who can see Finance",
    summary: "Lock the money side of Let Flow to the one or two people who handle it.",
    sections: [
      {
        heading: "New",
        items: [
          {
            title: "Access ticks for each staff member",
            body: "Admins can now untick Finance for anyone on the team. Without it, Month end, Invoices, Balances, Payouts, statements, Reports and landlord bank details leave their menu and they can't open them. They can still see whether a tenant has paid on the tenancy's Money tab, so they can answer calls. If the website editor is on, Website has its own tick too. Everyone already on the team keeps the access they had, and new invites start with Finance off.",
            where: "Settings > Team",
            href: "/settings?section=team",
          },
          {
            title: "Settings are for admins",
            body: "Agency settings are now admin-only. Other staff still choose their own emails and alerts under My notifications.",
            where: "My notifications",
            href: "/settings/notifications",
          },
        ],
      },
    ],
  },
  {
    id: "2026-12-04b",
    date: "2026-12-04",
    title: "Data requests and data protection complaints",
    summary: "Export or erase everything held about one person, and flag complaints about personal data.",
    sections: [
      {
        heading: "New",
        items: [
          {
            title: "Data requests",
            body: "When someone asks for a copy of their data, or for it to be deleted, search by their email to see everything held about them. Export it as a file to send with your reply, or erase what you don't need to keep. Records the law says you must keep, like tenancy and rent history, stay, and Let Flow tells you why so you can explain it in your reply. Admins only.",
            where: "Settings > Compliance > Data requests",
            href: "/settings/data-requests",
          },
          {
            title: "Data protection complaints",
            body: "Since June, the law says complaints about how you use someone's personal data must be acknowledged within 30 days. When you log a complaint, tick the data protection box, or mark an existing one, and it's labelled with a reminder of what to do.",
            where: "Complaints",
            href: "/complaints",
          },
        ],
      },
      {
        heading: "Improved",
        items: [
          {
            title: "Privacy notice on the portal",
            body: "The privacy notice on your portal now shows the full notice: what you collect, why, who you share it with, how long you keep it, and how to complain. Tenants and landlords can read it even if your own website doesn't have one yet.",
            where: "Sign-in page > Privacy",
          },
        ],
      },
    ],
  },
  {
    id: "2026-12-04a",
    date: "2026-12-04",
    title: "Inspections rebuilt for your phone",
    summary: "Walk round a property room by room on your phone, with fast photos, issues that become repairs, and tenant sign-off.",
    sections: [
      {
        heading: "On the visit",
        items: [
          {
            title: "Room by room, one item at a time",
            body: "Pick a room, tap an item, choose its condition and cleanliness, add photos and notes, then tap Done to move to the next item. Items open in place, so you never lose sight of the room. \"Rest all good\" marks every unchecked item in a room as Good in one tap.",
            where: "Inspections > open an inspection",
            href: "/inspections",
          },
          {
            title: "Quick photos and voice notes",
            body: "Take several photos in a row without leaving the camera, mark up a photo with circles and arrows, and speak notes instead of typing.",
          },
          {
            title: "Works without signal",
            body: "Everything is saved on the phone first and sends when you're back online. Tap the \"Save for offline\" button on the Inspections page before a visit with poor signal.",
            where: "Inspections",
            href: "/inspections",
          },
          {
            title: "Nothing left behind on the phone",
            body: "If work hasn't reached the office yet, a yellow banner shows on every page and the app keeps sending it whenever it's open. The Inspections list shows when each visit was last saved, so the office can see a walk-round is in progress.",
            where: "Inspections",
            href: "/inspections",
          },
          {
            title: "Meters, keys and alarms",
            body: "Record meter readings, keys handed over, and smoke and carbon monoxide alarm tests in one place.",
          },
        ],
      },
      {
        heading: "After the visit",
        items: [
          {
            title: "Issues become repairs",
            body: "Flag an item as a repair, cleaning or tenant damage, and say who is responsible. Raise a repair in one tap and its notes and photos go with it.",
            where: "Inspection > Issues and finish",
          },
          {
            title: "Tenant sign-off",
            body: "Tenants can sign on your phone, or you can send them the report to check in their portal. They have 7 days to comment and add photos; if they don't reply, it counts as accepted.",
            where: "Inspection > Issues and finish > Sign-off",
          },
          {
            title: "Deposit deductions from a check-out",
            body: "Items flagged as the tenant's can be costed and sent straight to the tenancy's deposit return.",
          },
        ],
      },
    ],
  },
  {
    id: "2026-12-02a",
    date: "2026-12-02",
    title: "Setup guide for admins",
    summary: "A checklist on the dashboard that walks admins through getting the agency set up.",
    sections: [
      {
        heading: "New",
        items: [
          {
            title: "Set up your agency checklist",
            body: "Admins now see a short checklist on the dashboard: check your agency details, invite your team, add your client account, set your default management fee, add your redress scheme, and add your first landlord and property. Each step ticks itself off once it's set up, and the checklist goes away when everything is done. You can hide it at any time and bring it back from Settings.",
            where: "Dashboard",
            href: "/",
          },
          {
            title: "Admin invites explain the first steps",
            body: "When you invite someone as an admin, their invite email now lists the setup steps so they know what to do once they've signed in.",
            where: "Settings > Team",
            href: "/settings?section=team",
          },
        ],
      },
    ],
  },
  {
    id: "2026-12-01d",
    date: "2026-12-01",
    title: "Security tightening",
    summary: "Stronger checks on who can see staff screens, add admins and accept landlord invites.",
    sections: [
      {
        heading: "What changed",
        items: [
          {
            title: "Simpler landlord portal invites",
            body: "Landlords now just sign in or create an account from their invite email, using the address you sent it to, and they're taken straight to their portal. Their account is only linked if the email matches.",
          },
          {
            title: "Team invites arrive by email link",
            body: "When you add someone to the team they get an email with a one-time link that works for 7 days. They sign in or create an account with that email address to join. If the email doesn't arrive, Settings shows the link so you can send it yourself.",
            where: "Settings > Team",
            href: "/settings?section=team",
          },
          {
            title: "AI features are off during the trial",
            body: "Reading certificates, invoices and PDF bank statements with AI, and AI drafting, are switched off while you're on the trial. Upload bank statements as CSV files from your online banking instead.",
          },
          {
            title: "Certificates and photos are private",
            body: "Compliance certificates, inspection photos and repair photos and files (including ones contractors email in) are now stored privately. They open only for signed-in staff, the property's landlord, or the tenant they're meant for, so a forwarded link no longer works for anyone else. Uploads must be a PDF or a photo, up to 4 MB.",
          },
          {
            title: "Admin-only money and settings tools",
            body: "Changing agency settings, connecting a bank account or online payments, downloading payout files and exporting finance data now need an admin. Other staff can still do day-to-day work, including bank statement uploads and tenant invites.",
          },
          {
            title: "Safer unsubscribe links",
            body: "The unsubscribe link in Let Flow emails now asks you to press a button first, so email security scanners can't switch your emails off by accident.",
          },
          {
            title: "Only admins can add admins",
            body: "Staff can still invite colleagues, but only an admin can invite someone as an admin.",
            where: "Settings > Team",
            href: "/settings",
          },
        ],
      },
    ],
  },
  {
    id: "2026-12-01c",
    date: "2026-12-01",
    title: "Edit your website from Let Flow",
    summary: "Agencies with a Let Flow website can now change its wording, add pages and set up the application form themselves.",
    sections: [
      {
        heading: "For agencies with the Let Flow website package",
        items: [
          {
            title: "Website editor",
            body: "Change the homepage, landlords, tenants, about and contact pages, add your own pages built from sections like text, photos, steps and questions, and set your logo, colours and how pages show in Google. Changes save as a draft: press Preview to see them on your real site, and an admin presses Publish to make them live. The last 20 versions are kept if you need to go back.",
            where: "Side menu > Website",
            href: "/website",
          },
          {
            title: "Your own application questions",
            body: "Change the wording on the application form, switch off parts you don't need, and add up to 10 questions of your own. Answers show on each application under Extra questions.",
            where: "Website > Application form",
            href: "/website?tab=apply",
          },
        ],
      },
    ],
  },
  {
    id: "2026-12-01b",
    date: "2026-12-01",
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
    id: "2026-12-01",
    date: "2026-12-01",
    title: "Refurb projects, paying up front and quicker paperwork",
    summary:
      "Plan bigger work with a budget and the landlord's sign-off, let landlords build up a refurb fund from their rent, and fill in certificates and contractor costs from the document.",
    sections: [
      {
        heading: "Refurbs",
        items: [
          {
            title: "Refurb projects",
            body: "Plan bigger work, like a new kitchen between tenants, with a scope, budget and finish date. Ask the landlord to approve it: they get an email and approve or decline in their portal (or record their answer yourself). Add each part as a job, and see what's quoted and spent against the budget. Jobs on an approved project within budget don't need a second approval.",
            where: "Property page > Repairs tab > Refurb projects",
          },
          {
            title: "Refurb fund",
            body: "With the landlord's agreement, hold back a % or a fixed amount of each rent payment for work on that home, up to a cap. The money stays in the client account, shows on their statements and portal, and refurb projects can pay from it first. You can release it back to the landlord at any time. It's always the landlord's own money: the agency never lends.",
            where: "Property page > Repairs tab > Refurb projects",
          },
          {
            title: "Pay for work up front and get it back from rent",
            body: "On a refurb project, tick \"Agency pays the contractors up front\" and choose how it's repaid: all the rent due to the landlord, or a set amount from each payment. The landlord sees and agrees these terms when they approve. Once the work is charged, each rent payment repays you automatically until it's cleared, with no interest or fees. Statements and the landlord portal show what's still owed, and the client account check allows for it. Pay the contractors from your office account, not the client account.",
            where: "Property page > Repairs tab > Refurb projects",
          },
        ],
      },
      {
        heading: "Paperwork",
        items: [
          {
            title: "Read certificate dates for you",
            body: "When you add a certificate with a file, press \"Read the dates for me\" and the type, dates, number and engineer are filled in. Check them, then save. If the document says unsatisfactory or the postcode doesn't match, you'll see a warning.",
            where: "Compliance > Add certificate",
            href: "/compliance",
          },
          {
            title: "Read contractor quotes and invoices",
            body: "On a repair, press \"Read amount\" next to a quote or invoice the contractor emailed in, then use the total as the job's quote or contractor cost.",
            where: "Repair page > The problem > files",
            href: "/tickets",
          },
          {
            title: "Your choice on AI",
            body: "Document reading uses AI only when someone presses the button, the AI provider can't train on your files, and nothing is saved until you check it. ID and Right to Rent documents are never sent. Turn it off for your agency in Settings.",
            where: "Settings > Agency",
            href: "/settings",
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
