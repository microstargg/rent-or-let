import type { Metadata } from "next";
import { TenantApplicationForm } from "@/components/forms/tenant-application-form";
import { PageHero } from "@/components/marketing/page-hero";
import { fetchListingsOrEmpty } from "@/lib/platform";
import { getTenant } from "@/lib/tenant";
import { getSiteDocument } from "@/lib/agency";
import { DEFAULT_APPLY_FORM } from "@repo/site-core";
import { withSeo } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  return withSeo("apply", await baseMetadata());
}

async function baseMetadata(): Promise<Metadata> {
  const { name } = await getTenant();
  const form = (await getSiteDocument())?.applyForm;
  return {
    title: form?.heading || "Apply to rent",
    description: `Submit a tenant application to ${name}.`,
  };
}

interface ApplyPageProps {
  searchParams: Promise<{ property?: string }>;
}

export default async function ApplyPage({ searchParams }: ApplyPageProps) {
  const properties = await fetchListingsOrEmpty();
  const { property } = await searchParams;
  const initialPropertyId = properties.some((p) => p.id === property) ? property : undefined;
  const form = (await getSiteDocument())?.applyForm ?? DEFAULT_APPLY_FORM;

  return (
    <>
      <PageHero
        eyebrow="Apply"
        title={form.heading || "Tenant application"}
        subtitle={
          form.intro ||
          "Complete this form to apply for a property. Reference checking normally takes five to ten working days."
        }
      />
      <div className="container mx-auto max-w-2xl px-4 py-12 md:py-16">
        <div className="rounded-xl border bg-card p-6 shadow-sm">
          {form.requirements?.length ? (
            <div className="text-sm text-muted-foreground">
              <p>All fields marked required must be completed. You will need:</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {form.requirements.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              All fields marked required must be completed. You will need ID, proof of residency and
              a holding deposit of one week&apos;s rent.
            </p>
          )}
          <TenantApplicationForm
            properties={properties.map((p) => ({ id: p.id, label: p.displayAddress }))}
            initialPropertyId={initialPropertyId}
            sections={form.sections}
            questions={form.questions}
            thankYou={form.thankYou}
          />
        </div>
      </div>
    </>
  );
}
