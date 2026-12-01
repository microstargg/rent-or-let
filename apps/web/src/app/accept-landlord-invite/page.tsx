import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getLandlordInviteByToken } from "@/lib/db/queries";

export default async function AcceptLandlordInvitePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  if (!token) {
    return <p className="p-8 text-muted-foreground">Invalid invite link.</p>;
  }

  const invite = await getLandlordInviteByToken(token);
  if (!invite) {
    return <p className="p-8 text-muted-foreground">This invite has expired or already been used.</p>;
  }

  const next = `/accept-landlord-invite/complete?token=${encodeURIComponent(token)}`;
  return (
    <div className="mx-auto max-w-md p-8">
      <h1 className="text-2xl font-bold">Accept landlord portal invite</h1>
      <p className="mt-2 text-muted-foreground">
        Sign in or create an account with <strong>{invite.email}</strong> to open your landlord portal.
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
