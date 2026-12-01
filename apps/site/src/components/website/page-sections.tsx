/* eslint-disable @next/next/no-img-element -- photos come from blob storage at any size */
import Link from "next/link";
import type { SiteSection } from "@repo/site-core";
import { Button } from "@/components/ui/button";
import { ActionLink, Line } from "@/veri/ui";
import { cn } from "@/lib/utils";
import { RichText } from "./rich-text";

function isInternal(href: string) {
  return href.startsWith("/") && !href.startsWith("//");
}

/** One section of a page built in the Website editor, in the standard layout. */
function DefaultSection({ section, index }: { section: SiteSection; index: number }) {
  const shaded = index % 2 === 1;
  const wrap = (children: React.ReactNode, narrow = false) => (
    <section className={cn("py-12 md:py-16", shaded && "bg-muted/40")}>
      <div className={cn("container mx-auto px-4", narrow ? "max-w-3xl" : "max-w-6xl")}>{children}</div>
    </section>
  );
  const heading = "heading" in section && section.heading ? (
    <h2 className="text-2xl font-bold tracking-tight md:text-3xl">{section.heading}</h2>
  ) : null;

  switch (section.type) {
    case "text":
      return wrap(
        <>
          {heading}
          <RichText body={section.body} className={cn("text-muted-foreground", heading && "mt-4")} />
        </>,
        true
      );
    case "imageText":
      return wrap(
        <div className="grid items-center gap-8 md:grid-cols-2 md:gap-12">
          <img
            src={section.imageUrl}
            alt={section.imageAlt}
            loading="lazy"
            className={cn(
              "aspect-[4/3] w-full rounded-xl object-cover",
              section.imageSide === "right" && "md:order-2"
            )}
          />
          <div>
            {heading}
            <RichText body={section.body} className={cn("text-muted-foreground", heading && "mt-4")} />
          </div>
        </div>
      );
    case "list":
      return wrap(
        <>
          {heading}
          {section.intro && <p className="mt-4 text-muted-foreground">{section.intro}</p>}
          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            {section.items.map((item) => (
              <li key={item} className="flex gap-3 rounded-lg border bg-card p-4">
                <span aria-hidden className="mt-2 size-2 shrink-0 rounded-full bg-primary" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </>
      );
    case "steps":
      return wrap(
        <>
          {heading}
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {section.items.map((step, i) => (
              <li key={step.title} className="rounded-xl border bg-card p-5">
                <span className="text-sm font-semibold text-primary">Step {i + 1}</span>
                <h3 className="mt-1 font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{step.description}</p>
              </li>
            ))}
          </ol>
        </>
      );
    case "faq":
      return wrap(
        <>
          {heading}
          <div className="mt-6 divide-y rounded-xl border bg-card">
            {section.items.map((item) => (
              <details key={item.question} className="group p-5">
                <summary className="cursor-pointer list-none font-medium marker:hidden">
                  <span className="flex items-center justify-between gap-4">
                    {item.question}
                    <span aria-hidden className="text-primary transition-transform group-open:rotate-45">
                      +
                    </span>
                  </span>
                </summary>
                <RichText body={item.answer} className="mt-3 text-sm text-muted-foreground" />
              </details>
            ))}
          </div>
        </>,
        true
      );
    case "cta":
      return (
        <section className="bg-primary py-12 text-primary-foreground md:py-16">
          <div className="container mx-auto flex max-w-6xl flex-col gap-6 px-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-2xl font-bold tracking-tight md:text-3xl">{section.heading}</h2>
              {section.body && <p className="mt-3 max-w-2xl text-primary-foreground/85">{section.body}</p>}
            </div>
            <Button asChild size="lg" variant="secondary" className="shrink-0">
              {isInternal(section.buttonHref) ? (
                <Link href={section.buttonHref}>{section.buttonLabel}</Link>
              ) : (
                <a href={section.buttonHref}>{section.buttonLabel}</a>
              )}
            </Button>
          </div>
        </section>
      );
  }
}

/** The same sections in Veri's own design. */
function VeriSection({ section, index }: { section: SiteSection; index: number }) {
  const heading = "heading" in section && section.heading ? <h2 className="v-h2">{section.heading}</h2> : null;
  const wrap = (children: React.ReactNode) => (
    <section className="v-section border-b border-[var(--v-line)]">
      <div className="v-wrap v-grid gap-y-8">{children}</div>
    </section>
  );

  switch (section.type) {
    case "text":
      return wrap(
        <>
          {heading && <div className="col-span-12 lg:col-span-4">{heading}</div>}
          <RichText
            body={section.body}
            className={cn("v-prose col-span-12 text-[1.0625rem]", heading ? "lg:col-span-7 lg:col-start-6" : "lg:col-span-8")}
          />
        </>
      );
    case "imageText":
      return wrap(
        <>
          <img
            src={section.imageUrl}
            alt={section.imageAlt}
            loading="lazy"
            className={cn(
              "col-span-12 aspect-[4/3] w-full object-cover lg:col-span-6",
              section.imageSide === "right" && "lg:order-2 lg:col-start-7"
            )}
          />
          <div className="col-span-12 lg:col-span-5 lg:self-center">
            {heading}
            <RichText body={section.body} className="v-prose mt-4 text-[1.0625rem]" />
          </div>
        </>
      );
    case "list":
      return wrap(
        <>
          <div className="col-span-12 lg:col-span-4">
            {heading}
            {section.intro && <p className="mt-4 text-[var(--v-muted)]">{section.intro}</p>}
          </div>
          <ul className="col-span-12 border-t-2 border-[var(--v-ink)] lg:col-span-7 lg:col-start-6" data-tick>
            {section.items.map((item, i) => (
              <Line key={item} i={i} label={item} />
            ))}
          </ul>
        </>
      );
    case "steps":
      return wrap(
        <>
          <div className="col-span-12 lg:col-span-4">{heading}</div>
          <ul className="col-span-12 border-t-2 border-[var(--v-ink)] lg:col-span-7 lg:col-start-6" data-tick>
            {section.items.map((step, i) => (
              <Line key={step.title} i={i} label={step.title} note={step.description} amount={`0${i + 1}`.slice(-2)} />
            ))}
          </ul>
        </>
      );
    case "faq":
      return wrap(
        <>
          <div className="col-span-12 lg:col-span-4">{heading}</div>
          <div className="col-span-12 border-t-2 border-[var(--v-ink)] lg:col-span-7 lg:col-start-6">
            {section.items.map((item) => (
              <details key={item.question} className="border-b border-[var(--v-line)] py-5">
                <summary className="cursor-pointer font-semibold">{item.question}</summary>
                <RichText body={item.answer} className="mt-3 text-[var(--v-muted)]" />
              </details>
            ))}
          </div>
        </>
      );
    case "cta":
      return (
        <section className={cn("v-section", index % 2 === 0 && "v-dark")}>
          <div className="v-wrap v-grid gap-y-8">
            <div className="col-span-12 lg:col-span-7">
              <h2 className="v-h2">{section.heading}</h2>
              {section.body && <p className="mt-4 text-[var(--v-muted)]">{section.body}</p>}
            </div>
            <div className="col-span-12 flex lg:col-span-5 lg:justify-end lg:self-end">
              <ActionLink href={section.buttonHref} variant="pen">
                {section.buttonLabel}
              </ActionLink>
            </div>
          </div>
        </section>
      );
  }
}

export function PageSections({ sections, veri }: { sections: SiteSection[]; veri: boolean }) {
  const Section = veri ? VeriSection : DefaultSection;
  return (
    <>
      {sections.map((section, i) => (
        <Section key={section.id} section={section} index={i} />
      ))}
    </>
  );
}
