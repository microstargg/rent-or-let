import { NextResponse } from "next/server";
import { requireStaffSession } from "@/lib/auth/server";
import { getStaffProfileById } from "@/lib/db/queries";
import { isWebsiteEditorEnabled } from "@/lib/db/queries/website";
import { hasStaffArea } from "@/lib/staff-access";

/**
 * Website area API guard: signed-in staff, on an agency with the paid editor switched
 * on (agencies.website_editor_enabled). Admins can publish; other staff save drafts.
 */
export async function requireWebsiteEditor() {
  const session = await requireStaffSession();
  if (!session) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) } as const;
  }
  if (!(await isWebsiteEditorEnabled())) {
    return {
      error: NextResponse.json({ error: "The website editor is not switched on for this agency." }, { status: 403 }),
    } as const;
  }
  const me = await getStaffProfileById(session.user.id);
  if (!hasStaffArea(me, "website")) {
    return {
      error: NextResponse.json(
        { error: "You don't have Website access. Ask an agency admin to turn it on." },
        { status: 403 }
      ),
    } as const;
  }
  return {
    error: null,
    session,
    isAdmin: me?.role === "admin",
    who: me?.fullName || session.user.email || null,
  } as const;
}

export function adminOnly() {
  return NextResponse.json({ error: "Only agency admins can publish website changes." }, { status: 403 });
}
