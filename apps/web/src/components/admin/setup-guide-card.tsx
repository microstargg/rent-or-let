"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import type { SetupStep } from "@/lib/setup-guide";
import { cn } from "@/lib/utils";

async function setDismissed(value: boolean) {
  const res = await fetch("/api/admin/settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ setup_guide_dismissed: value }),
  });
  return res.ok;
}

/** Dashboard: the admin's first-week setup checklist. Steps tick themselves off. */
export function SetupGuideCard({ steps }: { steps: SetupStep[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = steps.filter((s) => s.done).length;
  const next = steps.find((s) => !s.done)?.id;

  async function hide() {
    setBusy(true);
    setError(null);
    const ok = await setDismissed(true);
    setBusy(false);
    if (!ok) {
      setError("Couldn't hide the guide. Please try again.");
      return;
    }
    router.refresh();
  }

  return (
    <section aria-labelledby="setup-guide-title" className="mt-6 rounded-xl border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <h2 id="setup-guide-title" className="text-base font-semibold tracking-tight">
            Set up your agency
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {done} of {steps.length} done. Each step ticks itself off when it&apos;s set up.
          </p>
        </div>
        <button
          type="button"
          onClick={hide}
          disabled={busy}
          className="rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
        >
          Hide guide
        </button>
      </div>
      <div className="h-1.5 bg-muted" aria-hidden>
        <div className="h-full bg-emerald-600 transition-all" style={{ width: `${(done / steps.length) * 100}%` }} />
      </div>
      <ol className="divide-y">
        {steps.map((s, i) => (
          <li key={s.id} className="flex items-start gap-3 px-4 py-3">
            <span
              className={cn(
                "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                s.done ? "border-emerald-600 bg-emerald-600 text-white" : "border-border text-muted-foreground"
              )}
              aria-hidden
            >
              {s.done ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className={cn("text-sm font-medium", s.done && "text-muted-foreground line-through")}>
                {s.title}
                <span className="sr-only">{s.done ? " (done)" : " (to do)"}</span>
              </p>
              {!s.done && <p className="mt-0.5 text-sm text-muted-foreground">{s.text}</p>}
            </div>
            {!s.done && (
              <Link
                href={s.href}
                className={cn(
                  "shrink-0 rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted",
                  s.id === next && "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
                )}
              >
                {s.action}
              </Link>
            )}
          </li>
        ))}
      </ol>
      {error && (
        <p className="border-t px-4 py-2 text-sm text-red-700" aria-live="polite">
          {error}
        </p>
      )}
    </section>
  );
}

/** Settings: brings a hidden guide back to the dashboard. */
export function ShowSetupGuideCard({ done, total }: { done: number; total: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function show() {
    setBusy(true);
    setMsg(null);
    const ok = await setDismissed(false);
    setBusy(false);
    if (!ok) {
      setMsg("Not saved. Please try again.");
      return;
    }
    router.push("/");
  }

  return (
    <section className="rounded-xl border p-4">
      <h2 className="font-semibold">Setup guide</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {done} of {total} setup steps done. Show the guide on the dashboard again to finish the rest.
      </p>
      <button
        type="button"
        onClick={show}
        disabled={busy}
        className="mt-3 rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted disabled:opacity-50"
      >
        Show on dashboard
      </button>
      {msg && (
        <p className="mt-2 text-sm" aria-live="polite">
          {msg}
        </p>
      )}
    </section>
  );
}
