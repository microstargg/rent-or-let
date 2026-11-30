"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ReviewRequestSettings } from "@/lib/branch-settings";

/** Settings > Notifications: ask tenants for a review (off by default). */
export function ReviewRequestSettingsCard({ initial }: { initial: ReviewRequestSettings }) {
  const [enabled, setEnabled] = useState(Boolean(initial.enabled));
  const [url, setUrl] = useState(initial.url ?? "");
  const [afterRepair, setAfterRepair] = useState(initial.after_repair ?? true);
  const [afterMoveIn, setAfterMoveIn] = useState(initial.after_move_in ?? true);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setMsg(null);
    if (enabled && !url.trim()) {
      setBusy(false);
      setMsg("Add your review link first.");
      return;
    }
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        review_requests: { enabled, url: url.trim(), after_repair: afterRepair, after_move_in: afterMoveIn },
      }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setMsg(res.ok ? "Saved" : `Not saved: ${data.error ?? "check the link starts with https://"}`);
  }

  return (
    <section className="rounded-xl border p-4">
      <h2 className="font-semibold">Review requests</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Email tenants a link to leave a review. Each tenant is asked at most once every 6 months.
      </p>
      <label className="mt-3 flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        <span>Send review requests</span>
      </label>
      <div className="mt-3">
        <Label htmlFor="review_url">Review link</Label>
        <Input
          id="review_url"
          className="mt-1"
          type="url"
          placeholder="https://g.page/r/..."
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <p className="mt-1 text-xs text-muted-foreground">
          In Google Business Profile, choose &quot;Ask for reviews&quot; and copy the link.
        </p>
      </div>
      <fieldset className="mt-3 space-y-2 text-sm" disabled={!enabled}>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={afterRepair} onChange={(e) => setAfterRepair(e.target.checked)} />
          <span>The day after a repair they reported is marked complete</span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={afterMoveIn} onChange={(e) => setAfterMoveIn(e.target.checked)} />
          <span>Two weeks after they move in</span>
        </label>
      </fieldset>
      <div className="mt-4 flex items-center gap-3">
        <Button size="sm" onClick={save} disabled={busy}>
          Save
        </Button>
        {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
      </div>
    </section>
  );
}
