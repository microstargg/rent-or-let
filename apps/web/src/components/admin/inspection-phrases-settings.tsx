"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

/** Settings > Compliance: the quick-note chips staff tap on inspection items. */
export function InspectionPhrasesSettingsCard({ initial, defaults }: { initial: string[] | null; defaults: string[] }) {
  const [text, setText] = useState((initial?.length ? initial : defaults).join("\n"));
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(phrases: string[]) {
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inspection_phrases: phrases }),
    });
    setBusy(false);
    setMsg(res.ok ? "Saved" : "Not saved. Keep each phrase under 60 characters, 60 phrases at most.");
  }

  const phrases = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <section className="rounded-xl border p-4">
      <h2 className="font-semibold">Inspection quick notes</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Phrases staff can tap to add to an item&apos;s notes during an inspection. One per line, most used first.
      </p>
      <Textarea
        aria-label="Quick note phrases"
        className="mt-3 font-mono text-sm"
        rows={10}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={() => save(phrases)} disabled={busy}>
          Save
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setText(defaults.join("\n"));
            void save([]);
          }}
        >
          Use the standard list
        </Button>
        {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
      </div>
    </section>
  );
}
