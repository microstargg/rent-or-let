import { bindRequestAgency } from "@/lib/agency";
import { siteUrlFor } from "@repo/config/server";
import { requireStaffSession, requireStaffArea } from "@/lib/auth/server";
import { getStaffProfileById } from "@/lib/db/queries";
import { getSiteContentState, isWebsiteEditorEnabled, listSiteVersions } from "@/lib/db/queries/website";
import { AdminPageHeader } from "@/components/admin/admin-page";
import { WebsiteEditor } from "@/components/website/website-editor";

export const metadata = { title: "Website" };

export default async function WebsitePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireStaffArea("website");
  const [session, enabled, { tab }] = await Promise.all([requireStaffSession(), isWebsiteEditorEnabled(), searchParams]);

  if (!enabled) {
    return (
      <div className="space-y-6">
        <AdminPageHeader title="Website" />
        <p className="max-w-xl rounded-xl border p-5 text-sm text-muted-foreground">
          Editing your website from here is part of the Let Flow website package. Contact Let Flow to switch it on.
        </p>
      </div>
    );
  }

  const agency = await bindRequestAgency();
  const [state, versions, me] = await Promise.all([
    getSiteContentState(),
    listSiteVersions(),
    session?.user?.id ? getStaffProfileById(session.user.id) : null,
  ]);
  const siteUrl = siteUrlFor(agency);

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="Website"
        description="Change the wording on your public website, add pages and set up the application form. Changes save as a draft until an admin publishes them."
      />
      <WebsiteEditor
        initial={state.draft}
        hasUnpublishedChanges={state.hasUnpublishedChanges}
        publishedAt={state.publishedAt}
        publishedBy={state.publishedBy}
        versions={versions}
        isAdmin={me?.role === "admin"}
        isVeri={agency.slug === "veri-properties"}
        siteUrl={siteUrl}
        previewAvailable={Boolean(siteUrl && agency.runtime.revalidateSecret)}
        initialTab={tab}
      />
    </div>
  );
}
