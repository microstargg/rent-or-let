import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { bindRequestAgency } from "@/lib/agency";
import {
  getLandlordInviteByToken,
  acceptLandlordInvite,
  createLandlordProfile,
  getLandlordProfileByUserId,
} from "@/lib/db/queries";

/** Links the signed-in account (never one named in the request) to a landlord invite. */
export async function POST(request: Request) {
  await bindRequestAgency();
  const body = (await request.json().catch(() => ({}))) as { token?: string };
  if (!body.token) return NextResponse.json({ error: "Missing invite" }, { status: 400 });

  const { data: session } = await auth.getSession();
  const userId = session?.user?.id;
  const email = session?.user?.email;
  if (!userId || !email) return NextResponse.json({ error: "Sign in first" }, { status: 401 });

  const invite = await getLandlordInviteByToken(body.token);
  if (!invite) return NextResponse.json({ error: "Invalid invite" }, { status: 400 });
  if (invite.email.trim().toLowerCase() !== email.trim().toLowerCase()) {
    return NextResponse.json({ error: "Email mismatch" }, { status: 400 });
  }

  if (!(await getLandlordProfileByUserId(userId))) {
    await createLandlordProfile({ userId, branchId: invite.branchId, landlordId: invite.landlordId, email });
  }
  await acceptLandlordInvite(invite.id);
  return NextResponse.json({ ok: true });
}
