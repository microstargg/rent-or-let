import { requireStaffPage } from "@/lib/auth/server";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/admin-page";
import { MarkUpdatesSeen } from "@/components/admin/updates-seen";
import { LATEST_UPDATE, PLATFORM_UPDATES, featureCount, formatUpdateDate } from "@/lib/platform-updates";

export const metadata = { title: "What's new" };

export default async function PlatformUpdatesPage() {
  await requireStaffPage();
  return (
    <div>
      {LATEST_UPDATE && <MarkUpdatesSeen id={LATEST_UPDATE.id} />}
      <AdminPageHeader
        title="What's new"
        description="Improvements we've made to Let Flow. When something new ships, you'll see it in the notification bell."
      />

      <div className="mt-8 max-w-3xl space-y-12">
        {PLATFORM_UPDATES.map((update, i) => (
          <article key={update.id} id={update.id} className="scroll-mt-24">
            <header>
              <p className="text-sm text-muted-foreground">
                <time dateTime={update.date}>{formatUpdateDate(update.date)}</time>
                {i === 0 && (
                  <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    Latest
                  </span>
                )}
                <span className="ml-2">· {featureCount(update)} improvements</span>
              </p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight">{update.title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{update.summary}</p>
            </header>

            <div className="mt-6 space-y-8">
              {update.sections.map((section) => (
                <section key={section.heading}>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {section.heading}
                  </h3>
                  <ul className="mt-3 divide-y rounded-xl border">
                    {section.items.map((item) => (
                      <li key={item.title} className="px-4 py-3.5">
                        <p className="font-medium">{item.title}</p>
                        <p className="mt-1 text-sm text-muted-foreground">{item.body}</p>
                        {item.where && (
                          <p className="mt-1.5 text-xs text-muted-foreground">
                            Find it:{" "}
                            {item.href ? (
                              <Link href={item.href} className="font-medium text-primary hover:underline">
                                {item.where}
                              </Link>
                            ) : (
                              <span className="font-medium text-foreground">{item.where}</span>
                            )}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
