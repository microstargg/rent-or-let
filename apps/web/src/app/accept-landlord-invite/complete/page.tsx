import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { bindRequestAgency } from "@/lib/agency";
import {
  acceptLandlordInvite,
  createLandlordProfile,
  getLandlordInviteByToken,
  getLandlordProfileByUserId,
} from "@/lib/db/queries";

/** Links the signed-in account to the landlord named on the invite. */
export default async function AcceptLandlordInviteCompletePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  await bindRequestAgency();
  const { token } = await searchParams;
  if (!token) redirect("/login");

  const { data: session } = await auth.getSession();
  const userId = session?.user?.id;
  const userEmail = session?.user?.email;
  if (!userId || !userEmail) {
    redirect(`/login?next=${encodeURIComponent(`/accept-landlord-invite/complete?token=${token}`)}`);
  }

  const invite = await getLandlordInviteByToken(token);
  if (!invite) {
    return <p className="p-8 text-muted-foreground">This invite has expired or already been used.</p>;
  }
  if (invite.email.trim().toLowerCase() !== userEmail.trim().toLowerCase()) {
    return (
      <p className="p-8 text-muted-foreground">
        This invite was sent to a different email address. Sign in with the address the invite was sent to.
      </p>
    );
  }

  const existing = await getLandlordProfileByUserId(userId);
  if (!existing) {
    await createLandlordProfile({
      userId,
      branchId: invite.branchId,
      landlordId: invite.landlordId,
      email: userEmail,
    });
  }
  await acceptLandlordInvite(invite.id);
  redirect("/landlord-portal");
}
