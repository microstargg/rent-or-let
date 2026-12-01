import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { bindRequestAgency } from "@/lib/agency";
import { acceptStaffInvite } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

/** Adds the signed-in account to the team, if it uses the email the invite was sent to. */
export default async function AcceptStaffInviteCompletePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  await bindRequestAgency();
  const { token } = await searchParams;
  if (!token) redirect("/login");

  const { data: session } = await auth.getSession();
  const userId = session?.user?.id;
  const email = session?.user?.email;
  if (!userId || !email) {
    redirect(`/login?next=${encodeURIComponent(`/accept-staff-invite/complete?token=${token}`)}`);
  }

  const result = await acceptStaffInvite(token, userId, email);
  if (!result.ok) {
    return (
      <p className="p-8 text-muted-foreground">
        {result.reason === "email_mismatch"
          ? `This invite was sent to ${result.email}. Sign out, then sign in or create an account with that address.`
          : "This invite link has expired or already been used. Ask an admin to send a new one."}
      </p>
    );
  }
  redirect("/");
}
