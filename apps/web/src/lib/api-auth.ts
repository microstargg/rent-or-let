import { NextResponse } from "next/server";
import { requireStaffSession } from "@/lib/auth/server";
import { getStaffProfileById } from "@/lib/db/queries";
import { hasStaffArea, staffAreaLabel, type StaffArea } from "@/lib/staff-access";

export async function requireAdminApi() {
  const session = await requireStaffSession();
  if (!session) {
    return { session: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { session, error: null };
}

/**
 * Agency admins only: settings, bank connections, payout files and data exports.
 * Other staff get a 403 with a plain explanation.
 */
export async function requireAgencyAdminApi(what = "do this") {
  const session = await requireStaffSession();
  if (!session) {
    return { session: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const me = await getStaffProfileById(session.user.id);
  if (me?.role !== "admin") {
    return {
      session: null,
      error: NextResponse.json({ error: `Only agency admins can ${what}.` }, { status: 403 }),
    };
  }
  return { session, error: null };
}

/**
 * Staff with access to a locked area (Finance, Website). Admins always pass.
 * Others get a 403 that says who can give them access.
 */
export async function requireStaffAreaApi(area: StaffArea) {
  const session = await requireStaffSession();
  if (!session) {
    return { session: null, me: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  const me = await getStaffProfileById(session.user.id);
  if (!hasStaffArea(me, area)) {
    return {
      session: null,
      me: null,
      error: NextResponse.json(
        { error: `You don't have ${staffAreaLabel(area)} access. Ask an agency admin to turn it on.` },
        { status: 403 }
      ),
    };
  }
  return { session, me, error: null };
}

/** For routes open to all staff that hide or ignore some fields without an area. */
export async function sessionHasStaffArea(session: { user: { id: string } } | null, area: StaffArea) {
  if (!session) return false;
  return hasStaffArea(await getStaffProfileById(session.user.id), area);
}

export function verifyCronAuth(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = request.headers.get("authorization");
  return auth === `Bearer ${secret}`;
}
