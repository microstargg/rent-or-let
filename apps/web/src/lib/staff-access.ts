/**
 * Locked areas of the staff app. Admins always have every area. Other staff have an
 * area unless their `access` sets it to false, so existing staff keep everything and a
 * new area is open until an admin locks it. Plain data: safe to import from client code.
 */
export const STAFF_AREAS = [
  {
    id: "finance",
    label: "Finance",
    description:
      "Month end, invoices, balances, payouts, landlord statements and bank details, reports, and changing rent or credit on a tenancy.",
  },
  {
    id: "website",
    label: "Website",
    description: "The agency website editor.",
  },
] as const;

export type StaffArea = (typeof STAFF_AREAS)[number]["id"];

export type StaffAccess = Partial<Record<StaffArea, boolean>>;

/** Access a new invite starts with: everything but Finance. */
export const DEFAULT_INVITE_ACCESS: StaffAccess = { finance: false };

export function isStaffArea(value: string): value is StaffArea {
  return STAFF_AREAS.some((a) => a.id === value);
}

export function staffAreaLabel(area: StaffArea): string {
  return STAFF_AREAS.find((a) => a.id === area)?.label ?? area;
}

/** Reads the jsonb column, keeping only known areas set to false (locked). */
export function parseStaffAccess(raw: unknown): StaffAccess {
  const out: StaffAccess = {};
  if (!raw || typeof raw !== "object") return out;
  for (const area of STAFF_AREAS) {
    if ((raw as Record<string, unknown>)[area.id] === false) out[area.id] = false;
  }
  return out;
}

export function hasStaffArea(
  person: { role?: string | null; access?: unknown } | null | undefined,
  area: StaffArea
): boolean {
  if (!person) return false;
  if (person.role === "admin") return true;
  return parseStaffAccess(person.access)[area] !== false;
}

/** Every area for one person, for the nav and pages. */
export function staffAreasFor(person: { role?: string | null; access?: unknown } | null | undefined) {
  return Object.fromEntries(STAFF_AREAS.map((a) => [a.id, hasStaffArea(person, a.id)])) as Record<
    StaffArea,
    boolean
  >;
}
