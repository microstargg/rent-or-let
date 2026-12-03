"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { humanize } from "@/lib/utils";

interface Found {
  email: string;
  renters: { id: string; firstName: string; lastName: string }[];
  landlords: { id: string; firstName: string; lastName: string }[];
  counts: Record<string, number>;
}

interface Plan {
  email: string;
  remove: { label: string; count: number }[];
  keep: { label: string; count: number; reason: string }[];
}

async function post(email: string, action: string) {
  return fetch("/api/admin/data-requests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, action }),
  });
}

async function errorOf(res: Response, fallback: string) {
  const data = await res.json().catch(() => ({}));
  return data.error ?? data.issues?.[0]?.message ?? fallback;
}

export function DataRequestsClient() {
  const [email, setEmail] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function find(e: React.FormEvent) {
    e.preventDefault();
    setBusy("find");
    setError(null);
    setPlan(null);
    setDone(null);
    const res = await post(email, "find");
    setBusy(null);
    if (!res.ok) return setError(await errorOf(res, "Couldn't search for that email"));
    setFound(await res.json());
  }

  async function exportData() {
    setBusy("export");
    setError(null);
    const res = await post(email, "export");
    setBusy(null);
    if (!res.ok) return setError(await errorOf(res, "Couldn't export the data"));
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `personal-data-${email.trim().toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function preview() {
    setBusy("preview");
    setError(null);
    const res = await post(email, "erase_preview");
    setBusy(null);
    if (!res.ok) return setError(await errorOf(res, "Couldn't work out what would be erased"));
    setPlan(await res.json());
  }

  async function erase() {
    setBusy("erase");
    setError(null);
    const res = await post(email, "erase");
    setBusy(null);
    if (!res.ok) return setError(await errorOf(res, "Couldn't erase the data"));
    const result: Plan = await res.json();
    setPlan(null);
    setFound(null);
    setDone(
      result.remove.length
        ? `Deleted: ${result.remove.map((r) => `${r.count} ${r.label.toLowerCase()}`).join(", ")}.`
        : "There was nothing that could be deleted."
    );
  }

  const total = found ? Object.values(found.counts).reduce((a, b) => a + b, 0) : 0;

  return (
    <div className="space-y-4">
      <form onSubmit={find} className="rounded-lg border bg-card p-4">
        <Label htmlFor="dr-email">Their email address</Label>
        <div className="mt-1.5 flex gap-2">
          <Input
            id="dr-email"
            type="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setFound(null);
              setPlan(null);
            }}
          />
          <Button type="submit" disabled={busy !== null}>
            {busy === "find" ? "Searching…" : "Find"}
          </Button>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          Searches tenants, landlords, applications, enquiries, viewings, complaints, signatures and emails.
        </p>
      </form>

      {error && <p className="text-sm text-red-700">{error}</p>}
      {done && <p className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{done}</p>}

      {found && (
        <div className="rounded-lg border bg-card p-4 text-sm">
          {total === 0 ? (
            <p>Nothing in Let Flow matches {found.email}. Tell them you hold no data in this system, after checking paper files and inboxes.</p>
          ) : (
            <>
              <p className="font-medium">
                {[...found.renters.map((r) => `${r.firstName} ${r.lastName} (tenant)`), ...found.landlords.map((l) => `${l.firstName} ${l.lastName} (landlord)`)].join(", ") ||
                  found.email}
              </p>
              <ul className="mt-2 grid gap-x-6 gap-y-0.5 sm:grid-cols-2">
                {Object.entries(found.counts).map(([k, n]) => (
                  <li key={k} className="flex justify-between gap-2">
                    <span className="text-muted-foreground">{humanize(k)}</span>
                    <span>{n}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button type="button" onClick={exportData} disabled={busy !== null}>
                  {busy === "export" ? "Exporting…" : "Export personal data"}
                </Button>
                <Button type="button" variant="outline" onClick={preview} disabled={busy !== null}>
                  {busy === "preview" ? "Checking…" : "Erase…"}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {plan && (
        <div className="rounded-lg border border-red-200 bg-card p-4 text-sm">
          <p className="font-medium">Erasing {plan.email}</p>
          {plan.remove.length ? (
            <>
              <p className="mt-2">This deletes, and it can&apos;t be undone:</p>
              <ul className="mt-1 list-disc pl-5">
                {plan.remove.map((r) => (
                  <li key={r.label}>
                    {r.count} {r.label.toLowerCase()}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-2">There is nothing that can be deleted yet.</p>
          )}
          {plan.keep.length > 0 && (
            <>
              <p className="mt-3">Kept, because the law requires it. Say this in your reply:</p>
              <ul className="mt-1 space-y-1.5 pl-5">
                {plan.keep.map((k) => (
                  <li key={k.label} className="list-disc">
                    {k.count} {k.label.toLowerCase()}. <span className="text-muted-foreground">{k.reason}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="mt-4 flex gap-2">
            {plan.remove.length > 0 && (
              <Button type="button" variant="destructive" onClick={erase} disabled={busy !== null}>
                {busy === "erase" ? "Erasing…" : "Erase now"}
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={() => setPlan(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
