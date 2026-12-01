import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHero } from "@/components/marketing/page-hero";
import { PageSections } from "@/components/website/page-sections";
import { getSiteDocument } from "@/lib/agency";
import { getTenant } from "@/lib/tenant";
import { isVeriAgency } from "@/lib/veri";

interface CustomPageProps {
  params: Promise<{ page: string }>;
}

/** Pages the agency added in the platform's Website area. */
async function findPage(slug: string) {
  const doc = await getSiteDocument();
  return doc?.pages.find((p) => p.slug === slug) ?? null;
}

export async function generateMetadata({ params }: CustomPageProps): Promise<Metadata> {
  const page = await findPage((await params).page);
  if (!page) return {};
  return { title: page.title, description: page.description };
}

export default async function CustomPage({ params }: CustomPageProps) {
  const [page, tenant] = await Promise.all([findPage((await params).page), getTenant()]);
  if (!page) notFound();
  return (
    <>
      <PageHero title={page.title} subtitle={page.description} />
      <PageSections sections={page.sections} veri={isVeriAgency(tenant.id)} />
    </>
  );
}
