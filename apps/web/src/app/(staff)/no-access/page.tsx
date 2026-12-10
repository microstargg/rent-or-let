import Link from "next/link";
import { Lock } from "lucide-react";
import { requireStaffPageProfile } from "@/lib/auth/server";
import { isStaffArea, staffAreaLabel } from "@/lib/staff-access";
import { Button } from "@/components/ui/button";

export const metadata = { title: "No access" };

/** Where a locked page sends people who don't have that area. */
export default async function NoAccessPage({ searchParams }: { searchParams: Promise<{ area?: string }> }) {
  await requireStaffPageProfile();
  const { area } = await searchParams;
  const what = area && isStaffArea(area) ? staffAreaLabel(area) : area === "admin" ? "admin" : null;

  return (
    <div className="mx-auto mt-16 max-w-md rounded-xl border bg-card px-6 py-10 text-center">
      <Lock className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
      <h1 className="mt-4 text-lg font-semibold tracking-tight">
        {what === "admin" ? "Only agency admins can open this page" : `You don't have ${what ?? "access to this"}${what ? " access" : ""}`}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {what === "admin"
          ? "Ask an admin at your agency if you need something changed here."
          : "Ask an admin at your agency to turn it on for you in Settings > Team."}
      </p>
      <Button asChild className="mt-6">
        <Link href="/">Back to dashboard</Link>
      </Button>
    </div>
  );
}
