"use client";

/* eslint-disable @next/next/no-img-element -- uploaded photos at any size */
import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, Upload } from "lucide-react";
import {
  isUsablePageSlug,
  type SitePage,
  type SiteSection,
  type SiteSectionType,
} from "@repo/site-core";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { EditorCard, FORMAT_HINT, ItemListField, newId, StringListField, TextField, Toggle } from "./fields";

const SECTION_TYPES: Array<{ type: SiteSectionType; label: string; hint: string }> = [
  { type: "text", label: "Text", hint: "A heading and paragraphs" },
  { type: "imageText", label: "Photo and text", hint: "A photo beside some text" },
  { type: "list", label: "Bullet list", hint: "Short points in a grid" },
  { type: "steps", label: "Steps", hint: "Numbered steps, e.g. how to apply" },
  { type: "faq", label: "Questions and answers", hint: "Click to open each answer" },
  { type: "cta", label: "Call to action", hint: "A coloured band with one button" },
];

function blankSection(type: SiteSectionType): SiteSection {
  const id = newId();
  switch (type) {
    case "text":
      return { id, type, heading: "", body: "" };
    case "imageText":
      return { id, type, heading: "", body: "", imageUrl: "", imageAlt: "", imageSide: "left" };
    case "list":
      return { id, type, heading: "", intro: "", items: [""] };
    case "steps":
      return { id, type, heading: "", items: [{ title: "", description: "" }] };
    case "faq":
      return { id, type, heading: "", items: [{ question: "", answer: "" }] };
    case "cta":
      return { id, type, heading: "", body: "", buttonLabel: "Get in touch", buttonHref: "/contact" };
  }
}

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function PhotoField({
  url,
  alt,
  onUrl,
  onAlt,
}: {
  url: string;
  alt: string;
  onUrl: (url: string) => void;
  onAlt: (alt: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.set("file", file);
    const res = await fetch("/api/admin/website/images", { method: "POST", body: form });
    const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    setBusy(false);
    if (!res.ok || !body.url) {
      setError(body.error ?? "Upload failed. Please try again.");
      return;
    }
    onUrl(body.url);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {url ? (
          <img src={url} alt="" className="h-20 w-28 rounded-md border object-cover" />
        ) : (
          <div className="flex h-20 w-28 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">
            No photo
          </div>
        )}
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
            e.target.value = "";
          }}
        />
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
          <Upload className="size-4" /> {busy ? "Uploading…" : url ? "Replace photo" : "Upload photo"}
        </Button>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <TextField
        label="Describe the photo"
        hint="Read out by screen readers and used by search engines, e.g. “Our office on Kings Road”."
        value={alt}
        onChange={onAlt}
      />
    </div>
  );
}

function SectionEditor({ section, onChange }: { section: SiteSection; onChange: (s: SiteSection) => void }) {
  const heading =
    section.type !== "cta" ? (
      <TextField label="Heading (optional)" value={section.heading} onChange={(heading) => onChange({ ...section, heading })} />
    ) : null;

  switch (section.type) {
    case "text":
      return (
        <>
          {heading}
          <TextField label="Text" multiline rows={8} hint={FORMAT_HINT} value={section.body} onChange={(body) => onChange({ ...section, body })} />
        </>
      );
    case "imageText":
      return (
        <>
          {heading}
          <TextField label="Text" multiline rows={6} hint={FORMAT_HINT} value={section.body} onChange={(body) => onChange({ ...section, body })} />
          <PhotoField
            url={section.imageUrl}
            alt={section.imageAlt}
            onUrl={(imageUrl) => onChange({ ...section, imageUrl })}
            onAlt={(imageAlt) => onChange({ ...section, imageAlt })}
          />
          <fieldset className="flex gap-4 text-sm">
            <legend className="mb-1 font-medium">Photo on the</legend>
            {(["left", "right"] as const).map((side) => (
              <label key={side} className="flex items-center gap-1.5">
                <input type="radio" checked={section.imageSide === side} onChange={() => onChange({ ...section, imageSide: side })} />
                {side}
              </label>
            ))}
          </fieldset>
        </>
      );
    case "list":
      return (
        <>
          {heading}
          <TextField label="Intro (optional)" multiline rows={2} value={section.intro} onChange={(intro) => onChange({ ...section, intro })} />
          <StringListField label="Points" items={section.items} onChange={(items) => onChange({ ...section, items })} addLabel="Add point" minItems={1} />
        </>
      );
    case "steps":
      return (
        <>
          {heading}
          <ItemListField
            label="Steps"
            itemName="Step"
            items={section.items}
            onChange={(items) => onChange({ ...section, items })}
            fields={[
              { key: "title", label: "Title" },
              { key: "description", label: "Description", multiline: true },
            ]}
            newItem={() => ({ title: "", description: "" })}
            addLabel="Add step"
            minItems={1}
            maxItems={10}
          />
        </>
      );
    case "faq":
      return (
        <>
          {heading}
          <ItemListField
            label="Questions"
            itemName="Question"
            items={section.items}
            onChange={(items) => onChange({ ...section, items })}
            fields={[
              { key: "question", label: "Question" },
              { key: "answer", label: "Answer", multiline: true },
            ]}
            newItem={() => ({ question: "", answer: "" })}
            addLabel="Add question"
            minItems={1}
            maxItems={30}
          />
        </>
      );
    case "cta":
      return (
        <>
          <TextField label="Heading" value={section.heading} onChange={(h) => onChange({ ...section, heading: h })} />
          <TextField label="Text (optional)" multiline rows={2} value={section.body} onChange={(body) => onChange({ ...section, body })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Button text" value={section.buttonLabel} onChange={(buttonLabel) => onChange({ ...section, buttonLabel })} />
            <TextField
              label="Button goes to"
              hint="A page on your site like /contact, or a full web address."
              value={section.buttonHref}
              onChange={(buttonHref) => onChange({ ...section, buttonHref })}
            />
          </div>
        </>
      );
  }
}

function PageEditor({
  page,
  onChange,
  onDelete,
  takenSlugs,
}: {
  page: SitePage;
  onChange: (page: SitePage) => void;
  onDelete: () => void;
  takenSlugs: string[];
}) {
  const [adding, setAdding] = useState(false);
  const slugProblem = !page.slug
    ? "Add a web address."
    : !isUsablePageSlug(page.slug)
      ? "Use lower-case words and dashes only, and not the name of a built-in page."
      : takenSlugs.includes(page.slug)
        ? "Another page already uses this address."
        : null;

  const setSections = (sections: SiteSection[]) => onChange({ ...page, sections });
  const moveSection = (from: number, to: number) => {
    if (to < 0 || to >= page.sections.length) return;
    const next = [...page.sections];
    const [s] = next.splice(from, 1);
    next.splice(to, 0, s as SiteSection);
    setSections(next);
  };

  return (
    <div className="space-y-4">
      <EditorCard title="Page details">
        <TextField label="Page title" value={page.title} onChange={(title) => onChange({ ...page, title })} />
        <div className="space-y-1.5">
          <TextField
            label="Web address"
            value={page.slug}
            onChange={(slug) => onChange({ ...page, slug: slug.toLowerCase().replace(/[^a-z0-9-]/g, "-") })}
            hint={`Shows as yoursite/${page.slug || "…"}`}
          />
          {slugProblem && <p className="text-sm text-red-700">{slugProblem}</p>}
        </div>
        <TextField
          label="Short description"
          hint="Shown under the title and in search results."
          multiline
          rows={2}
          value={page.description}
          onChange={(description) => onChange({ ...page, description })}
        />
        <Toggle label="Show in the website menu" checked={page.showInMenu} onChange={(showInMenu) => onChange({ ...page, showInMenu })} />
      </EditorCard>

      {page.sections.map((section, i) => (
        <section key={section.id} className="rounded-xl border p-4 md:p-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="font-semibold">
              {i + 1}. {SECTION_TYPES.find((t) => t.type === section.type)?.label}
            </h3>
            <div className="flex items-center gap-0.5">
              <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Move section up" disabled={i === 0} onClick={() => moveSection(i, i - 1)}>
                <ArrowUp className="size-4" />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Move section down" disabled={i === page.sections.length - 1} onClick={() => moveSection(i, i + 1)}>
                <ArrowDown className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 text-red-700 hover:text-red-800"
                aria-label="Remove section"
                onClick={() => setSections(page.sections.filter((s) => s.id !== section.id))}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          </div>
          <div className="space-y-4">
            <SectionEditor
              section={section}
              onChange={(next) => setSections(page.sections.map((s) => (s.id === section.id ? next : s)))}
            />
          </div>
        </section>
      ))}

      {adding ? (
        <div className="rounded-xl border border-dashed p-4">
          <p className="mb-3 text-sm font-medium">Choose a section</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {SECTION_TYPES.map((t) => (
              <button
                key={t.type}
                type="button"
                className="rounded-lg border p-3 text-left text-sm transition-colors hover:bg-muted/50"
                onClick={() => {
                  setSections([...page.sections, blankSection(t.type)]);
                  setAdding(false);
                }}
              >
                <span className="font-medium">{t.label}</span>
                <span className="block text-xs text-muted-foreground">{t.hint}</span>
              </button>
            ))}
          </div>
          <Button type="button" variant="ghost" size="sm" className="mt-3" onClick={() => setAdding(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => setAdding(true)} disabled={page.sections.length >= 30}>
            <Plus className="size-4" /> Add section
          </Button>
          <Button type="button" variant="ghost" className="text-red-700 hover:text-red-800" onClick={onDelete}>
            <Trash2 className="size-4" /> Delete page
          </Button>
        </div>
      )}
    </div>
  );
}

/** Custom pages: list on the left, the chosen page on the right. */
export function PagesEditor({ pages, onChange }: { pages: SitePage[]; onChange: (pages: SitePage[]) => void }) {
  const [selected, setSelected] = useState<string | null>(pages[0]?.id ?? null);
  const current = pages.find((p) => p.id === selected) ?? null;

  function addPage() {
    const page: SitePage = { id: newId(), slug: "", title: "New page", description: "", showInMenu: false, sections: [blankSection("text")] };
    onChange([...pages, page]);
    setSelected(page.id);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[14rem_1fr]">
      <nav aria-label="Your pages" className="space-y-1">
        {pages.length === 0 && <p className="text-sm text-muted-foreground">No extra pages yet.</p>}
        {pages.map((page) => (
          <button
            key={page.id}
            type="button"
            onClick={() => setSelected(page.id)}
            aria-current={page.id === selected ? "page" : undefined}
            className={cn(
              "block w-full rounded-md px-3 py-2 text-left text-sm",
              page.id === selected ? "bg-muted font-medium" : "hover:bg-muted/50"
            )}
          >
            {page.title || "Untitled"}
            <span className="block truncate text-xs text-muted-foreground">/{page.slug || "…"}</span>
          </button>
        ))}
        <Button type="button" variant="outline" size="sm" className="mt-2 w-full" onClick={addPage} disabled={pages.length >= 30}>
          <Plus className="size-4" /> New page
        </Button>
      </nav>
      {current ? (
        <PageEditor
          key={current.id}
          page={current}
          takenSlugs={pages.filter((p) => p.id !== current.id).map((p) => p.slug)}
          onChange={(next) => {
            const wasAuto = !current.slug || current.slug === slugify(current.title);
            const withSlug = wasAuto && next.title !== current.title ? { ...next, slug: slugify(next.title) } : next;
            onChange(pages.map((p) => (p.id === current.id ? withSlug : p)));
          }}
          onDelete={() => {
            if (!window.confirm(`Delete the page “${current.title}”? It comes off the website when you publish.`)) return;
            onChange(pages.filter((p) => p.id !== current.id));
            setSelected(null);
          }}
        />
      ) : (
        <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
          Add pages such as “Student lets”, “Areas we cover” or “Meet the team”. Each page is built from sections you stack in order.
        </p>
      )}
    </div>
  );
}
