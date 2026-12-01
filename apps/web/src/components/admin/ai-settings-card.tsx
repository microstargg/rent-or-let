"use client";

import { useState } from "react";

/** Settings > Agency: the agency's own switch for AI document reading. */
export function AiSettingsCard({ initial, configured }: { initial: boolean; configured: boolean }) {
  const [on, setOn] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(next: boolean) {
    setOn(next);
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ai_document_reading: next }),
    });
    setBusy(false);
    if (!res.ok) {
      setOn(!next);
      setMsg("Not saved. Please try again.");
      return;
    }
    setMsg(next ? "On" : "Off");
  }

  return (
    <section className="rounded-xl border p-4">
      <h2 className="font-semibold">AI document reading</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Adds &ldquo;Read the dates for me&rdquo; when you add a certificate, and &ldquo;Read amount&rdquo; on contractor quotes and
        invoices on a repair. A file is only sent when someone presses the button, the AI provider can&apos;t train on it, and
        nothing is saved until you check it. ID and Right to Rent documents are never sent.
      </p>
      <label className="mt-3 flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={on} disabled={busy || !configured} onChange={(e) => save(e.target.checked)} />
        <span>Let staff read documents with AI</span>
      </label>
      {!configured && <p className="mt-2 text-xs text-muted-foreground">AI features are switched off during the trial.</p>}
      {msg && (
        <p className="mt-2 text-sm" aria-live="polite">
          {msg}
        </p>
      )}
    </section>
  );
}
