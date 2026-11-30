"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Hit {
  kind: string;
  id: string;
  title: string;
  detail: string | null;
  href: string;
}

const KIND_LABEL: Record<string, string> = {
  property: "Property",
  tenant: "Tenant",
  landlord: "Landlord",
  tenancy: "Tenancy",
  repair: "Repair",
  contractor: "Contractor",
};

const OPEN_EVENT = "letflow:open-search";

/** Button that opens the search box. "bar" sits above the menu; "icon" goes in the mobile top bar. */
export function GlobalSearchTrigger({ variant }: { variant: "bar" | "icon" }) {
  const open = () => window.dispatchEvent(new Event(OPEN_EVENT));
  if (variant === "icon") {
    return (
      <Button type="button" variant="ghost" size="icon" className="h-11 w-11" onClick={open} aria-label="Search">
        <Search className="h-5 w-5" />
      </Button>
    );
  }
  return (
    <button
      type="button"
      onClick={open}
      className="mx-3 mb-2 flex w-[calc(100%-1.5rem)] items-center gap-2 rounded-md border bg-background px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted/50"
    >
      <Search className="h-4 w-4" aria-hidden />
      <span className="flex-1">Search</span>
      <kbd className="hidden rounded border px-1.5 text-[10px] font-medium md:inline">Ctrl K</kbd>
    </button>
  );
}

/** The search dialog. Mounted once in the staff shell; Ctrl+K or / opens it. */
export function GlobalSearchDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    setQ("");
    setHits([]);
  }, []);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    const onKey = (e: KeyboardEvent) => {
      const typing =
        e.target instanceof HTMLElement &&
        (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable);
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === "/" && !typing) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_EVENT, onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setHits([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/admin/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        const data = await res.json();
        setHits(data.hits ?? []);
        setActive(0);
      } catch {
        /* aborted or offline */
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  function go(hit: Hit) {
    close();
    router.push(hit.href);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 px-4 pt-[10vh]" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        className="w-full max-w-xl overflow-hidden rounded-xl border bg-background shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            ref={inputRef}
            id="global-search-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, hits.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter" && hits[active]) {
                e.preventDefault();
                go(hits[active]);
              }
            }}
            placeholder="Address, postcode, name, phone, payment ref or repair"
            className="h-12 flex-1 bg-transparent text-base outline-none"
            autoComplete="off"
          />
          <Button type="button" variant="ghost" size="icon" onClick={close} aria-label="Close search">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto">
          {q.trim().length < 2 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">Type at least two letters.</p>
          ) : hits.length ? (
            <ul role="listbox">
              {hits.map((h, i) => (
                <li key={`${h.kind}:${h.id}`} role="option" aria-selected={i === active}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(i)}
                    onClick={() => go(h)}
                    className={cn("flex w-full items-start gap-3 px-4 py-2.5 text-left", i === active && "bg-muted")}
                  >
                    <span className="mt-0.5 w-20 shrink-0 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {KIND_LABEL[h.kind] ?? h.kind}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{h.title}</span>
                      {h.detail && <span className="block truncate text-sm text-muted-foreground">{h.detail}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-6 text-sm text-muted-foreground">{loading ? "Searching…" : "Nothing found."}</p>
          )}
        </div>
      </div>
    </div>
  );
}
