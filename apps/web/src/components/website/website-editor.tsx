"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Eye, RotateCcw, Upload } from "lucide-react";
import type { SiteDocument } from "@repo/site-core";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AboutEditor, ContactEditor, HomeEditor, LandlordsEditor, LookEditor, TenantsEditor, type Edit } from "./content-editors";
import { PagesEditor } from "./pages-editor";
import { ApplyFormEditor } from "./apply-form-editor";

export interface WebsiteEditorProps {
  initial: SiteDocument;
  hasUnpublishedChanges: boolean;
  publishedAt: string | null;
  publishedBy: string | null;
  versions: Array<{ id: string; publishedAt: string; publishedBy: string | null }>;
  isAdmin: boolean;
  isVeri: boolean;
  siteUrl: string | null;
  previewAvailable: boolean;
  initialTab?: string;
}

const TABS = [
  { id: "home", label: "Homepage", path: "/" },
  { id: "landlords", label: "Landlords", path: "/landlords" },
  { id: "tenants", label: "Tenants", path: "/tenants" },
  { id: "about", label: "About", path: "/about" },
  { id: "contact", label: "Contact & legal", path: "/contact" },
  { id: "pages", label: "Extra pages", path: "/" },
  { id: "apply", label: "Application form", path: "/apply" },
  { id: "look", label: "Logo, colours & search", path: "/" },
  { id: "history", label: "History", path: "/" },
] as const;
type TabId = (typeof TABS)[number]["id"];

type SaveState = "saved" | "dirty" | "saving" | "error";

function when(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function WebsiteEditor(props: WebsiteEditorProps) {
  const [doc, setDoc] = useState<SiteDocument>(props.initial);
  const [tab, setTab] = useState<TabId>(
    (TABS.find((x) => x.id === props.initialTab)?.id ?? "home") as TabId
  );
  const [save, setSave] = useState<SaveState>("saved");
  const [unpublished, setUnpublished] = useState(props.hasUnpublishedChanges);
  const [publishedAt, setPublishedAt] = useState(props.publishedAt);
  const [busy, setBusy] = useState<null | "publish" | "preview" | "discard" | "restore">(null);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string; issues?: string[] } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(doc);
  latest.current = doc;

  const persist = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setSave("saving");
    const res = await fetch("/api/admin/website", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ document: latest.current }),
    }).catch(() => null);
    const ok = Boolean(res?.ok);
    setSave(ok ? "saved" : "error");
    return ok;
  }, []);

  const edit: Edit = useCallback(
    (fn) => {
      setDoc((prev) => {
        const next = structuredClone(prev);
        fn(next);
        return next;
      });
      setSave("dirty");
      setUnpublished(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void persist(), 1200);
    },
    [persist]
  );

  // Warn before leaving with an unsaved change.
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (save === "dirty" || save === "saving") e.preventDefault();
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [save]);

  function chooseTab(id: TabId) {
    setTab(id);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", id);
    window.history.replaceState(null, "", url);
  }

  async function preview() {
    setBusy("preview");
    setMessage(null);
    // Open the tab now so pop-up blockers allow it, then point it at the signed link.
    const win = window.open("about:blank", "_blank");
    const saved = save === "saved" || (await persist());
    const res = saved
      ? await fetch("/api/admin/website/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: TABS.find((t) => t.id === tab)?.path ?? "/" }),
        }).catch(() => null)
      : null;
    const body = (await res?.json().catch(() => ({}))) as { url?: string; error?: string } | undefined;
    setBusy(null);
    if (!res?.ok || !body?.url) {
      win?.close();
      setMessage({ tone: "bad", text: body?.error ?? "Couldn't open the preview. Please try again." });
      return;
    }
    if (win) win.location.href = body.url;
    else window.location.href = body.url;
  }

  async function publish() {
    setBusy("publish");
    setMessage(null);
    if (save !== "saved" && !(await persist())) {
      setBusy(null);
      setMessage({ tone: "bad", text: "Your changes couldn't be saved, so nothing was published. Please try again." });
      return;
    }
    const res = await fetch("/api/admin/website/publish", { method: "POST" }).catch(() => null);
    const body = (await res?.json().catch(() => ({}))) as { error?: string; issues?: string[]; publishedAt?: string } | undefined;
    setBusy(null);
    if (!res?.ok) {
      setMessage({ tone: "bad", text: body?.error ?? "Publishing failed. Please try again.", issues: body?.issues });
      return;
    }
    setUnpublished(false);
    setPublishedAt(body?.publishedAt ?? new Date().toISOString());
    setMessage({ tone: "ok", text: "Published. Your website will show the changes within a minute." });
  }

  async function discard() {
    if (!window.confirm("Throw away all changes since the last publish?")) return;
    setBusy("discard");
    if (timer.current) clearTimeout(timer.current);
    await fetch("/api/admin/website/discard", { method: "POST" }).catch(() => null);
    window.location.reload();
  }

  async function restore(id: string, at: string) {
    if (!window.confirm(`Put the version from ${when(at)} live again? Unpublished changes will be replaced.`)) return;
    setBusy("restore");
    const res = await fetch("/api/admin/website/restore", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => null);
    if (res?.ok) {
      window.location.reload();
      return;
    }
    setBusy(null);
    setMessage({ tone: "bad", text: "Couldn't restore that version. Please try again." });
  }

  const saveText =
    save === "saving" ? "Saving…" : save === "dirty" ? "Unsaved changes" : save === "error" ? "Not saved. Check your connection." : "Draft saved";

  return (
    <div className="space-y-5">
      <div className="sticky top-0 z-20 -mx-4 flex flex-wrap items-center gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
        <div className="mr-auto text-sm">
          <p className={cn("font-medium", save === "error" && "text-red-700")} aria-live="polite">
            {saveText}
          </p>
          <p className="text-xs text-muted-foreground">
            {unpublished
              ? publishedAt
                ? `Not live yet. Last published ${when(publishedAt)}.`
                : "Not live yet. Your website shows its original wording until you publish."
              : `Live since ${when(publishedAt)}.`}
          </p>
        </div>
        {props.siteUrl && (
          <Button asChild variant="ghost" size="sm">
            <a href={props.siteUrl} target="_blank" rel="noreferrer">
              <ExternalLink className="size-4" /> View website
            </a>
          </Button>
        )}
        {unpublished && publishedAt && (
          <Button variant="ghost" size="sm" onClick={discard} disabled={busy !== null}>
            <RotateCcw className="size-4" /> Discard changes
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={preview} disabled={busy !== null || !props.previewAvailable} title={props.previewAvailable ? undefined : "Preview isn't set up for this website yet"}>
          <Eye className="size-4" /> {busy === "preview" ? "Opening…" : "Preview"}
        </Button>
        {props.isAdmin ? (
          <Button size="sm" onClick={publish} disabled={busy !== null || (!unpublished && save === "saved")}>
            <Upload className="size-4" /> {busy === "publish" ? "Publishing…" : "Publish"}
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">An admin publishes your changes.</p>
        )}
      </div>

      {message && (
        <div
          role="status"
          className={cn(
            "rounded-lg border p-3 text-sm",
            message.tone === "ok" ? "border-green-300 bg-green-50 text-green-800" : "border-red-300 bg-red-50 text-red-800"
          )}
        >
          <p className="font-medium">{message.text}</p>
          {message.issues?.length ? (
            <ul className="mt-2 list-disc space-y-0.5 pl-5">
              {message.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          ) : null}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[12rem_1fr]">
        <nav aria-label="Website sections" className="-mx-1 flex gap-1 overflow-x-auto pb-1 lg:mx-0 lg:flex-col lg:overflow-visible">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => chooseTab(t.id)}
              aria-current={tab === t.id ? "page" : undefined}
              className={cn(
                "shrink-0 rounded-md px-3 py-2 text-left text-sm",
                tab === t.id ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              )}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0 max-w-3xl">
          {tab === "home" && <HomeEditor doc={doc} edit={edit} />}
          {tab === "landlords" && <LandlordsEditor doc={doc} edit={edit} />}
          {tab === "tenants" && <TenantsEditor doc={doc} edit={edit} />}
          {tab === "about" && <AboutEditor doc={doc} edit={edit} />}
          {tab === "contact" && <ContactEditor doc={doc} edit={edit} />}
          {tab === "pages" && <PagesEditor pages={doc.pages} onChange={(pages) => edit((d) => void (d.pages = pages))} />}
          {tab === "apply" && <ApplyFormEditor form={doc.applyForm} onChange={(applyForm) => edit((d) => void (d.applyForm = applyForm))} />}
          {tab === "look" && <LookEditor doc={doc} edit={edit} isVeri={props.isVeri} />}
          {tab === "history" && (
            <section className="rounded-xl border p-4 md:p-5">
              <h3 className="font-semibold">Published versions</h3>
              <p className="mt-0.5 text-sm text-muted-foreground">The last 20 versions you published. Restoring one puts it live straight away.</p>
              {props.versions.length === 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">Nothing published yet.</p>
              ) : (
                <ul className="mt-4 divide-y">
                  {props.versions.map((v, i) => (
                    <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                      <span>
                        {when(v.publishedAt)}
                        {v.publishedBy ? ` by ${v.publishedBy}` : ""}
                        {i === 0 && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs">Live</span>}
                      </span>
                      {i > 0 && props.isAdmin && (
                        <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => restore(v.id, v.publishedAt)}>
                          Restore
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
