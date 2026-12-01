"use client";

import type { SiteContent } from "@repo/config/types";
import { SEO_PAGE_KEYS, type SeoPageKey, type SiteDocument } from "@repo/site-core";
import { Input } from "@/components/ui/input";
import { EditorCard, ItemListField, StringListField, TextField } from "./fields";

export type Edit = (fn: (doc: SiteDocument) => void) => void;

const titled = [
  { key: "title" as const, label: "Title" },
  { key: "description" as const, label: "Description", multiline: true },
];
const blankTitled = () => ({ title: "", description: "" });

function ensureHome(site: SiteContent): NonNullable<SiteContent["home"]> {
  site.home ??= { eyebrow: "", title: "", trustPoints: [], landlordsBlurb: "", tenantsBlurb: "" };
  return site.home;
}

export function HomeEditor({ doc, edit }: { doc: SiteDocument; edit: Edit }) {
  const { site } = doc;
  const home = site.home ?? { eyebrow: "", title: "", trustPoints: [], landlordsBlurb: "", tenantsBlurb: "" };
  return (
    <div className="space-y-4">
      <EditorCard title="Top of the page" description="The first thing visitors see, above the property search.">
        <TextField label="Small heading above the title" value={home.eyebrow} onChange={(v) => edit((d) => void (ensureHome(d.site).eyebrow = v))} />
        <TextField label="Main title" value={home.title} onChange={(v) => edit((d) => void (ensureHome(d.site).title = v))} />
        <TextField label="Intro" multiline rows={3} value={site.hero.subtitle} onChange={(v) => edit((d) => void (d.site.hero.subtitle = v))} />
        <TextField label="Area you cover" hint="e.g. Middlesbrough and Teesside" value={site.region} onChange={(v) => edit((d) => void (d.site.region = v || undefined))} />
      </EditorCard>
      <EditorCard title="Why choose us" description="Up to six short facts. The figure is optional, e.g. “40+ yrs”.">
        <ItemListField
          label="Trust points"
          itemName="Point"
          items={home.trustPoints}
          onChange={(v) => edit((d) => void (ensureHome(d.site).trustPoints = v))}
          fields={[{ key: "stat", label: "Figure (optional)" }, ...titled]}
          newItem={() => ({ title: "", description: "", stat: "" })}
          addLabel="Add point"
          maxItems={6}
        />
      </EditorCard>
      <EditorCard title="Landlords and tenants panels">
        <TextField label="Landlords panel" multiline rows={2} value={home.landlordsBlurb} onChange={(v) => edit((d) => void (ensureHome(d.site).landlordsBlurb = v))} />
        <TextField label="Tenants panel" multiline rows={2} value={home.tenantsBlurb} onChange={(v) => edit((d) => void (ensureHome(d.site).tenantsBlurb = v))} />
      </EditorCard>
    </div>
  );
}

export function LandlordsEditor({ doc, edit }: { doc: SiteDocument; edit: Edit }) {
  const l = doc.site.landlords;
  return (
    <div className="space-y-4">
      <EditorCard title="Top of the page">
        <TextField label="Small heading" value={l.hero.eyebrow} onChange={(v) => edit((d) => void (d.site.landlords.hero.eyebrow = v))} />
        <TextField label="Title" value={l.hero.title} onChange={(v) => edit((d) => void (d.site.landlords.hero.title = v))} />
        <TextField label="Intro" multiline rows={3} value={l.hero.subtitle} onChange={(v) => edit((d) => void (d.site.landlords.hero.subtitle = v))} />
      </EditorCard>
      <EditorCard title="About your service">
        <StringListField label="Paragraphs" multiline items={l.intro} onChange={(v) => edit((d) => void (d.site.landlords.intro = v))} addLabel="Add paragraph" maxItems={10} />
        <StringListField label="Services included" items={l.services} onChange={(v) => edit((d) => void (d.site.landlords.services = v))} addLabel="Add service" maxItems={20} />
        <TextField label="Contractors and emergencies" multiline rows={4} value={l.contractors} onChange={(v) => edit((d) => void (d.site.landlords.contractors = v))} />
      </EditorCard>
      <EditorCard
        title="Landlord fees"
        description="Letting agents must publish their fees, so the table always needs at least one fee. Show VAT-inclusive amounts."
      >
        <TextField label="Fees summary" multiline rows={2} value={l.fees.summary} onChange={(v) => edit((d) => void (d.site.landlords.fees.summary = v))} />
        {l.fees.items.map((group, gi) => (
          <div key={gi} className="space-y-3 rounded-lg border p-3">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <TextField
                  label={`Fee group ${gi + 1}`}
                  value={group.category}
                  onChange={(v) => edit((d) => void (d.site.landlords.fees.items[gi]!.category = v))}
                />
              </div>
              <button
                type="button"
                className="mb-2 text-sm font-medium text-red-700 hover:underline disabled:opacity-40"
                disabled={l.fees.items.length <= 1}
                onClick={() => edit((d) => void d.site.landlords.fees.items.splice(gi, 1))}
              >
                Remove group
              </button>
            </div>
            <ItemListField
              label="Fees"
              itemName="Fee"
              items={group.fees}
              onChange={(v) => edit((d) => void (d.site.landlords.fees.items[gi]!.fees = v))}
              fields={[
                { key: "label", label: "Fee" },
                { key: "amount", label: "Amount", placeholder: "£150.00 (inc. VAT)" },
                { key: "note", label: "Note (optional)", multiline: true },
              ]}
              newItem={() => ({ label: "", amount: "", note: "" })}
              addLabel="Add fee"
              minItems={1}
              maxItems={20}
            />
          </div>
        ))}
        <button
          type="button"
          className="text-sm font-medium text-primary hover:underline"
          onClick={() => edit((d) => void d.site.landlords.fees.items.push({ category: "", fees: [{ label: "", amount: "" }] }))}
        >
          + Add fee group
        </button>
      </EditorCard>
    </div>
  );
}

export function TenantsEditor({ doc, edit }: { doc: SiteDocument; edit: Edit }) {
  const t = doc.site.tenants;
  return (
    <div className="space-y-4">
      <EditorCard title="Top of the page">
        <TextField label="Small heading" value={t.hero.eyebrow} onChange={(v) => edit((d) => void (d.site.tenants.hero.eyebrow = v))} />
        <TextField label="Title" value={t.hero.title} onChange={(v) => edit((d) => void (d.site.tenants.hero.title = v))} />
        <TextField label="Intro" multiline rows={3} value={t.hero.subtitle} onChange={(v) => edit((d) => void (d.site.tenants.hero.subtitle = v))} />
        <ItemListField label="Trust points" itemName="Point" items={t.trustPoints} onChange={(v) => edit((d) => void (d.site.tenants.trustPoints = v))} fields={titled} newItem={blankTitled} addLabel="Add point" maxItems={6} />
      </EditorCard>
      <EditorCard title="We are here for you">
        <TextField label="First paragraph" multiline value={t.intro} onChange={(v) => edit((d) => void (d.site.tenants.intro = v))} />
        <TextField label="Second paragraph" multiline value={t.benefits} onChange={(v) => edit((d) => void (d.site.tenants.benefits = v))} />
      </EditorCard>
      <EditorCard title="Choosing an area">
        <TextField label="Heading" value={t.choosingArea.title} onChange={(v) => edit((d) => void (d.site.tenants.choosingArea.title = v))} />
        <TextField label="Intro" multiline rows={2} value={t.choosingArea.intro} onChange={(v) => edit((d) => void (d.site.tenants.choosingArea.intro = v))} />
        <StringListField label="Points" items={t.choosingArea.points} onChange={(v) => edit((d) => void (d.site.tenants.choosingArea.points = v))} addLabel="Add point" maxItems={12} />
      </EditorCard>
      <EditorCard title="Finding a property">
        <TextField label="Heading" value={t.findingProperty.title} onChange={(v) => edit((d) => void (d.site.tenants.findingProperty.title = v))} />
        <StringListField label="Paragraphs" multiline items={t.findingProperty.paragraphs} onChange={(v) => edit((d) => void (d.site.tenants.findingProperty.paragraphs = v))} addLabel="Add paragraph" maxItems={6} />
      </EditorCard>
      <EditorCard title="Securing your new home">
        <TextField label="Heading" value={t.securingProperty.title} onChange={(v) => edit((d) => void (d.site.tenants.securingProperty.title = v))} />
        <ItemListField label="Steps" itemName="Step" items={t.securingProperty.steps} onChange={(v) => edit((d) => void (d.site.tenants.securingProperty.steps = v))} fields={titled} newItem={blankTitled} addLabel="Add step" maxItems={8} />
      </EditorCard>
      <EditorCard title="Permitted payments" description="Required by the Tenant Fees Act, so the list always needs at least one line.">
        <StringListField label="Payments" items={t.permittedPayments} onChange={(v) => edit((d) => void (d.site.tenants.permittedPayments = v))} addLabel="Add payment" minItems={1} maxItems={15} />
      </EditorCard>
      <EditorCard title="Living in your new home">
        <TextField label="Heading" value={t.livingInHome.title} onChange={(v) => edit((d) => void (d.site.tenants.livingInHome.title = v))} />
        <TextField label="Intro" multiline rows={2} value={t.livingInHome.intro} onChange={(v) => edit((d) => void (d.site.tenants.livingInHome.intro = v))} />
        <ItemListField label="Points" itemName="Point" items={t.livingInHome.points} onChange={(v) => edit((d) => void (d.site.tenants.livingInHome.points = v))} fields={titled} newItem={blankTitled} addLabel="Add point" maxItems={8} />
      </EditorCard>
      <EditorCard title="Your responsibilities">
        <TextField label="Heading" value={t.responsibilities.title} onChange={(v) => edit((d) => void (d.site.tenants.responsibilities.title = v))} />
        <TextField label="Intro" multiline rows={2} value={t.responsibilities.intro} onChange={(v) => edit((d) => void (d.site.tenants.responsibilities.intro = v))} />
        <StringListField label="Responsibilities" items={t.responsibilities.points} onChange={(v) => edit((d) => void (d.site.tenants.responsibilities.points = v))} addLabel="Add line" maxItems={12} />
        <TextField label="Closing paragraph" multiline rows={3} value={t.responsibilities.outro} onChange={(v) => edit((d) => void (d.site.tenants.responsibilities.outro = v))} />
        <TextField label="Confidentiality note" multiline rows={2} value={t.confidentiality} onChange={(v) => edit((d) => void (d.site.tenants.confidentiality = v))} />
      </EditorCard>
    </div>
  );
}

export function AboutEditor({ doc, edit }: { doc: SiteDocument; edit: Edit }) {
  const a = doc.site.about;
  return (
    <div className="space-y-4">
      <EditorCard title="About your agency">
        <TextField label="Summary" multiline rows={4} hint="Also used as the about page's search description." value={a.summary} onChange={(v) => edit((d) => void (d.site.about.summary = v))} />
        <StringListField label="Paragraphs" multiline items={a.paragraphs} onChange={(v) => edit((d) => void (d.site.about.paragraphs = v))} addLabel="Add paragraph" maxItems={12} />
      </EditorCard>
      <EditorCard title="Highlights">
        <ItemListField label="Highlights" itemName="Highlight" items={a.highlights} onChange={(v) => edit((d) => void (d.site.about.highlights = v))} fields={titled} newItem={blankTitled} addLabel="Add highlight" maxItems={8} />
      </EditorCard>
      <EditorCard title="Why choose us">
        <TextField label="Side panel" multiline rows={3} value={a.sidebar} onChange={(v) => edit((d) => void (d.site.about.sidebar = v || undefined))} />
        <TextField label="Why choose us line" multiline rows={2} value={a.whyChoose} onChange={(v) => edit((d) => void (d.site.about.whyChoose = v || undefined))} />
        <ItemListField label="Three pillars" itemName="Pillar" items={a.pillars} onChange={(v) => edit((d) => void (d.site.about.pillars = v))} fields={titled} newItem={blankTitled} addLabel="Add pillar" maxItems={6} />
      </EditorCard>
    </div>
  );
}

export function ContactEditor({ doc, edit }: { doc: SiteDocument; edit: Edit }) {
  const { contact, cmp, deposits, fees, memberships, legal } = doc.site;
  const address = contact.address ?? { line1: "", line2: "", city: "", postcode: "" };
  const setAddress = (key: keyof typeof address, v: string) =>
    edit((d) => {
      d.site.contact.address = { ...(d.site.contact.address ?? { line1: "", line2: "", city: "", postcode: "" }), [key]: v };
      const a = d.site.contact.address;
      if (!a.line1 && !a.line2 && !a.city && !a.postcode) d.site.contact.address = undefined;
    });
  return (
    <div className="space-y-4">
      <EditorCard title="Contact details" description="Shown in the header, footer and contact page.">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Phone" type="tel" value={contact.phone} onChange={(v) => edit((d) => void (d.site.contact.phone = v || undefined))} />
          <TextField label="Email" type="email" value={contact.email} onChange={(v) => edit((d) => void (d.site.contact.email = v))} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Address line 1" value={address.line1} onChange={(v) => setAddress("line1", v)} />
          <TextField label="Address line 2" value={address.line2} onChange={(v) => setAddress("line2", v)} />
          <TextField label="Town" value={address.city} onChange={(v) => setAddress("city", v)} />
          <TextField label="Postcode" value={address.postcode} onChange={(v) => setAddress("postcode", v)} />
        </div>
        <ItemListField
          label="Opening hours"
          itemName="Day"
          hint="Leave empty if you have no public office hours."
          items={contact.hours}
          onChange={(v) => edit((d) => void (d.site.contact.hours = v.length ? v : undefined))}
          fields={[
            { key: "day", label: "Day", placeholder: "Monday" },
            { key: "hours", label: "Hours", placeholder: "09:00 – 17:00" },
          ]}
          newItem={() => ({ day: "", hours: "" })}
          addLabel="Add day"
          maxItems={7}
        />
      </EditorCard>
      <EditorCard title="Memberships and protection" description="Your redress, client money and deposit details stay on the site; keep them up to date.">
        <StringListField label="Memberships" items={memberships} onChange={(v) => edit((d) => void (d.site.memberships = v))} addLabel="Add membership" maxItems={12} />
        <TextField label="Client money protection scheme" value={cmp.scheme} onChange={(v) => edit((d) => void (d.site.cmp.scheme = v))} />
        <TextField label="CMP certificate link" value={cmp.certificateUrl} onChange={(v) => edit((d) => void (d.site.cmp.certificateUrl = v))} />
        <TextField label="How deposits are protected" multiline rows={3} value={deposits.note} onChange={(v) => edit((d) => void (d.site.deposits.note = v))} />
      </EditorCard>
      <EditorCard title="Tenant fee notes">
        <TextField label="Holding deposit" multiline rows={2} value={fees.holdingDepositNote} onChange={(v) => edit((d) => void (d.site.fees.holdingDepositNote = v))} />
        <TextField label="Tenancy deposit" multiline rows={2} value={fees.tenancyDepositNote} onChange={(v) => edit((d) => void (d.site.fees.tenancyDepositNote = v))} />
        <TextField label="Link to the government's permitted payments guide" value={fees.permittedPaymentsUrl} onChange={(v) => edit((d) => void (d.site.fees.permittedPaymentsUrl = v))} />
      </EditorCard>
      <EditorCard title="Company details for the privacy notice" description="All optional.">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Registered company name" value={legal?.companyName} onChange={(v) => edit((d) => void (d.site.legal = { ...d.site.legal, companyName: v || undefined }))} />
          <TextField label="Company number" value={legal?.companyNumber} onChange={(v) => edit((d) => void (d.site.legal = { ...d.site.legal, companyNumber: v || undefined }))} />
          <TextField label="ICO registration number" value={legal?.icoRegistrationNumber} onChange={(v) => edit((d) => void (d.site.legal = { ...d.site.legal, icoRegistrationNumber: v || undefined }))} />
          <TextField label="Privacy email" value={legal?.privacyEmail} onChange={(v) => edit((d) => void (d.site.legal = { ...d.site.legal, privacyEmail: v || undefined }))} />
        </div>
      </EditorCard>
    </div>
  );
}

const SEO_LABELS: Record<SeoPageKey, string> = {
  home: "Homepage",
  properties: "Properties",
  landlords: "Landlords",
  tenants: "Tenants",
  about: "About",
  contact: "Contact",
  apply: "Apply",
};

function ColourField({ label, value, onChange }: { label: string; value?: string; onChange: (v: string | undefined) => void }) {
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${label} picker`}
          className="h-10 w-12 cursor-pointer rounded-md border"
          value={value || "#1a2b3c"}
          onChange={(e) => onChange(e.target.value)}
        />
        <Input aria-label={label} className="max-w-[8rem]" placeholder="Default" value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)} />
        {value && (
          <button type="button" className="text-sm text-muted-foreground hover:underline" onClick={() => onChange(undefined)}>
            Use default
          </button>
        )}
      </div>
    </div>
  );
}

export function LookEditor({ doc, edit, isVeri }: { doc: SiteDocument; edit: Edit; isVeri: boolean }) {
  const lines = doc.brand.logoLines ?? ["", "", ""];
  return (
    <div className="space-y-4">
      <EditorCard title="Logo" description="The text logo in the header, over up to three lines.">
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <TextField
              key={i}
              label={`Line ${i + 1}`}
              value={lines[i]}
              onChange={(v) =>
                edit((d) => {
                  const next = [...(d.brand.logoLines ?? ["", "", ""])] as [string, string, string];
                  next[i] = v;
                  d.brand.logoLines = next;
                })
              }
            />
          ))}
        </div>
      </EditorCard>
      {!isVeri && (
        <EditorCard title="Colours" description="Pick dark enough colours for white text to read clearly on them.">
          <ColourField label="Main colour" value={doc.brand.primaryColor} onChange={(v) => edit((d) => void (d.brand.primaryColor = v))} />
          <ColourField label="Highlight colour" value={doc.brand.accentColor} onChange={(v) => edit((d) => void (d.brand.accentColor = v))} />
        </EditorCard>
      )}
      <EditorCard title="Search engines" description="How each page appears in Google. Leave blank to use the page's own wording.">
        {SEO_PAGE_KEYS.map((key) => (
          <div key={key} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
            <TextField
              label={`${SEO_LABELS[key]} title`}
              maxLength={70}
              value={doc.seo[key]?.title}
              onChange={(v) => edit((d) => void (d.seo[key] = { ...d.seo[key], title: v || undefined }))}
            />
            <TextField
              label={`${SEO_LABELS[key]} description`}
              maxLength={160}
              value={doc.seo[key]?.description}
              onChange={(v) => edit((d) => void (d.seo[key] = { ...d.seo[key], description: v || undefined }))}
            />
          </div>
        ))}
      </EditorCard>
    </div>
  );
}
