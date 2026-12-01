import { NextResponse } from "next/server";
import { requireStaffSession } from "@/lib/auth/server";
import { getStaffProfileById } from "@/lib/db/queries";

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

export function verifyCronAuth(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = request.headers.get("authorization");
  return auth === `Bearer ${secret}`;
}
