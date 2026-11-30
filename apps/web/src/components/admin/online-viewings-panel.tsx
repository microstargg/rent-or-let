"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface SlotItem {
  id: string;
  startsAt: string;
  capacity: number;
  booked: number;
}

export interface ApplicantItem {
  enquiryId: string;
  name: string;
  contact: string;
  summary: string;
  enquiredAt: string;
  wantsAlerts: boolean;
  alreadySent: boolean;
}

function when(iso: string) {
  return new Date(iso).toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Europe/London",
  });
}

async function post(propertyId: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(`/api/admin/properties/${propertyId}/lettings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
}

/** Times the website lets applicants book. Lives on the property's Viewings & keys tab. */
export function ViewingSlotsPanel({
  propertyId,
  slots,
  available,
}: {
  propertyId: string;
  slots: SlotItem[];
  available: boolean;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const date = String(fd.get("date") ?? "");
    const time = String(fd.get("time") ?? "");
    const count = Math.max(1, Math.min(20, Number(fd.get("count")) || 1));
    const gap = Math.max(5, Number(fd.get("gap")) || 20);
    const first = new Date(`${date}T${time}`);
    if (Number.isNaN(first.getTime())) {
      setError("Pick a date and time.");
      return;
    }
    const starts = Array.from({ length: count }, (_, i) => new Date(first.getTime() + i * gap * 60_000).toISOString());
    setBusy(true);
    setError(null);
    const { ok, data } = await post(propertyId, { action: "add_slots", starts, capacity: Number(fd.get("capacity")) || 1 });
    setBusy(false);
    if (!ok) {
      setError(typeof data.error === "string" ? data.error : "Couldn't add those times.");
      return;
    }
    setAdding(false);
    router.refresh();
  }

  async function remove(id: string) {
    setBusy(true);
    await post(propertyId, { action: "delete_slot", slot_id: id });
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="space-y-3">
      {!available && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
          The website only offers these times while the home is marked available.
        </p>
      )}
      {slots.length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {slots.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <span>
                <span className="font-medium">{when(s.startsAt)}</span>
                <span className="ml-2 text-muted-foreground">
                  {s.booked >= s.capacity
                    ? "Booked"
                    : s.capacity > 1
                      ? `${s.booked} of ${s.capacity} booked`
                      : "Free"}
                </span>
              </span>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => remove(s.id)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          No times open. Add some and applicants can pick one on your website. They get a confirmation and a reminder, and the viewing goes in the diary.
        </p>
      )}
      {adding ? (
        <form onSubmit={add} className="grid gap-3 rounded-xl border p-4 sm:grid-cols-5">
          <div className="sm:col-span-2">
            <Label htmlFor="vs_date">Day</Label>
            <Input id="vs_date" name="date" type="date" required className="mt-1" />
          </div>
          <div>
            <Label htmlFor="vs_time">First viewing</Label>
            <Input id="vs_time" name="time" type="time" required defaultValue="16:00" className="mt-1" />
          </div>
          <div>
            <Label htmlFor="vs_count">How many</Label>
            <Input id="vs_count" name="count" type="number" min={1} max={20} defaultValue={3} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="vs_gap">Minutes apart</Label>
            <Input id="vs_gap" name="gap" type="number" min={5} max={240} step={5} defaultValue={20} className="mt-1" />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="vs_cap">People per time</Label>
            <Input id="vs_cap" name="capacity" type="number" min={1} max={20} defaultValue={1} className="mt-1" />
            <p className="mt-1 text-xs text-muted-foreground">More than 1 makes it an open house.</p>
          </div>
          {error && <p className="text-sm text-red-600 sm:col-span-5">{error}</p>}
          <div className="flex gap-2 sm:col-span-5">
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? "Adding…" : "Add times"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
          + Open viewing times
        </Button>
      )}
    </div>
  );
}

/** Applicant register matches for this home, with one button to email those who asked. */
export function MatchingApplicantsPanel({
  propertyId,
  applicants,
  available,
}: {
  propertyId: string;
  applicants: ApplicantItem[];
  available: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const toEmail = applicants.filter((a) => a.wantsAlerts && !a.alreadySent).length;

  async function send() {
    setBusy(true);
    const { ok, data } = await post(propertyId, { action: "send_alerts" });
    setBusy(false);
    if (!ok) {
      setResult(typeof data.error === "string" ? data.error : "Nothing was sent. Please try again.");
      return;
    }
    const failed = Array.isArray(data.failed) ? data.failed.length : 0;
    setResult(`Emailed ${data.emailed} ${data.emailed === 1 ? "person" : "people"}${failed ? `, ${failed} failed` : ""}.`);
    router.refresh();
  }

  if (!applicants.length) {
    return (
      <p className="text-sm text-muted-foreground">
        Nobody on the register matches this home yet. Applicants join when they tick &ldquo;email me similar homes&rdquo; on your website, or when you add what they&apos;re looking for to an enquiry.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <ul className="divide-y rounded-xl border bg-card">
        {applicants.map((a) => (
          <li key={a.enquiryId} className="flex flex-wrap items-start justify-between gap-2 px-4 py-2.5 text-sm">
            <div className="min-w-0">
              <p className="font-medium">{a.name}</p>
              <p className="text-muted-foreground">
                {a.summary} · {a.contact}
              </p>
            </div>
            <span className="text-xs text-muted-foreground">
              {a.alreadySent ? "Emailed about this home" : a.wantsAlerts ? "Wants emails" : "Call them"}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="outline" disabled={busy || !toEmail || !available} onClick={send}>
          {busy ? "Sending…" : `Email ${toEmail} about this home`}
        </Button>
        <span className="text-xs text-muted-foreground">
          {available
            ? "New matches are also emailed automatically each morning."
            : "Mark the home available to email them."}
        </span>
      </div>
      {result && <p className="text-sm" aria-live="polite">{result}</p>}
    </div>
  );
}
