import Link from "next/link";
import { Button } from "@/components/ui/button";
import { bindRequestAgency } from "@/lib/agency";
import { getStaffInviteByToken } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export default async function AcceptStaffInvitePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const agency = await bindRequestAgency();
  const { token } = await searchParams;
  const invite = token ? await getStaffInviteByToken(token) : null;
  if (!token || !invite) {
    return (
      <p className="p-8 text-muted-foreground">
        This invite link has expired or already been used. Ask an admin to send a new one.
      </p>
    );
  }

  const next = `/accept-staff-invite/complete?token=${encodeURIComponent(token)}`;
  return (
    <div className="mx-auto max-w-md p-8">
      <h1 className="text-2xl font-bold">Join {agency.config.name}</h1>
      <p className="mt-2 text-muted-foreground">
        Sign in or create an account with <strong>{invite.email}</strong> to accept the invite.
      </p>
      <div className="mt-6 space-y-3">
        <Button asChild className="w-full">
          <Link href={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link>
        </Button>
        <Button asChild variant="outline" className="w-full">
          <Link href={`/sign-up?next=${encodeURIComponent(next)}&email=${encodeURIComponent(invite.email)}`}>
            Create account
          </Link>
        </Button>
      </div>
    </div>
  );
}
