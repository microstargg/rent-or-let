"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface PlannedRow {
  id: string;
  title: string;
  kind: string;
  everyMonths: number;
  complianceType: string | null;
  due: string | null;
  booked: boolean;
  leadDays: number;
  active: boolean;
  contractorName: string | null;
  lastTicketId: string | null;
  lastInspectionId: string | null;
}

export interface PresetOption {
  key: string;
  title: string;
  hint: string;
  kind: string;
  complianceType: string | null;
}

function ukDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function ruleText(r: PlannedRow): string {
  if (r.complianceType) return `Before the certificate runs out (${r.leadDays} days ahead)`;
  const every = r.everyMonths === 12 ? "Every year" : r.everyMonths % 12 === 0 ? `Every ${r.everyMonths / 12} years` : `Every ${r.everyMonths} months`;
  return `${every}, created ${r.leadDays} days ahead`;
}

export function PlannedMaintenancePanel({
  propertyId,
  rows,
  presets,
  contractors,
  staff,
}: {
  propertyId: string;
  rows: PlannedRow[];
  presets: PresetOption[];
  contractors: { id: string; name: string }[];
  staff: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [custom, setCustom] = useState(false);

  async function call(url: string, method: string, body?: unknown) {
    setBusy(true);
    setError(null);
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    setBusy(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Something went wrong. Please try again.");
      return false;
    }
    router.refresh();
    return true;
  }

  const taken = new Set(rows.map((r) => r.title));
  const available = presets.filter((p) => !taken.has(p.title));
  const addingPreset = presets.find((p) => p.key === adding);

  return (
    <div className="space-y-3">
      {rows.length ? (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="font-medium">
                  {r.title}
                  {!r.active && <span className="ml-2 text-xs font-normal text-muted-foreground">(paused)</span>}
                </p>
                <p className="text-sm text-muted-foreground">
                  {ruleText(r)}
                  {r.contractorName ? ` · ${r.contractorName}` : r.kind === "job" ? " · no contractor set" : ""}
                </p>
                <p className="text-sm">
                  {r.due ? (
                    r.booked ? (
                      <>
                        Due {ukDate(r.due)} ·{" "}
                        <a
                          className="text-primary hover:underline"
                          href={r.lastTicketId ? `/tickets/${r.lastTicketId}` : r.lastInspectionId ? `/inspections/${r.lastInspectionId}` : "#"}
                        >
                          already created
                        </a>
                      </>
                    ) : (
                      <>Next due {ukDate(r.due)}</>
                    )
                  ) : (
                    "No date yet"
                  )}
                </p>
              </div>
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => call(`/api/admin/schedules/${r.id}`, "PATCH", { active: !r.active })}
                >
                  {r.active ? "Pause" : "Resume"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => call(`/api/admin/schedules/${r.id}`, "DELETE")}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">
          Nothing planned yet. Add a schedule and the job or inspection is created for you when it&apos;s due.
        </p>
      )}

      {available.length > 0 && !adding && !custom && (
        <div className="flex flex-wrap gap-2">
          {available.map((p) => (
            <Button key={p.key} size="sm" variant="outline" disabled={busy} onClick={() => setAdding(p.key)}>
              + {p.title}
            </Button>
          ))}
          <Button size="sm" variant="ghost" onClick={() => setCustom(true)}>
            + Something else
          </Button>
        </div>
      )}

      {addingPreset && (
        <form
          className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const ok = await call(`/api/admin/properties/${propertyId}/schedules`, "POST", {
              action: "preset",
              preset: addingPreset.key,
              contractor_id: (fd.get("contractor_id") as string) || null,
              assignee_staff_id: (fd.get("assignee_staff_id") as string) || null,
              first_due: (fd.get("first_due") as string) || null,
            });
            if (ok) setAdding(null);
          }}
        >
          <div className="sm:col-span-2">
            <p className="font-medium">{addingPreset.title}</p>
            <p className="text-sm text-muted-foreground">{addingPreset.hint}</p>
          </div>
          {addingPreset.kind === "job" && (
            <div>
              <Label htmlFor="pm_contractor">Usual contractor</Label>
              <select id="pm_contractor" name="contractor_id" className="mt-1 min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm">
                <option value="">Choose when it&apos;s created</option>
                {contractors.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <Label htmlFor="pm_staff">{addingPreset.kind === "inspection" ? "Who inspects" : "Staff member responsible"}</Label>
            <select id="pm_staff" name="assignee_staff_id" className="mt-1 min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm">
              <option value="">Nobody yet</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          {!addingPreset.complianceType && (
            <div>
              <Label htmlFor="pm_first">First due</Label>
              <Input id="pm_first" name="first_due" type="date" required />
            </div>
          )}
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" size="sm" disabled={busy}>
              Add schedule
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {custom && (
        <form
          className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const ok = await call(`/api/admin/properties/${propertyId}/schedules`, "POST", {
              action: "custom",
              kind: fd.get("kind"),
              title: fd.get("title"),
              every_months: Number(fd.get("every_months")),
              first_due: fd.get("first_due"),
              lead_days: Number(fd.get("lead_days") || 14),
              contractor_id: (fd.get("contractor_id") as string) || null,
              assignee_staff_id: (fd.get("assignee_staff_id") as string) || null,
            });
            if (ok) setCustom(false);
          }}
        >
          <div className="sm:col-span-2">
            <Label htmlFor="pmc_title">What needs doing?</Label>
            <Input id="pmc_title" name="title" required placeholder="e.g. Fire alarm service" />
          </div>
          <div>
            <Label htmlFor="pmc_kind">Type</Label>
            <select id="pmc_kind" name="kind" className="mt-1 min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm">
              <option value="job">Contractor job</option>
              <option value="inspection">Inspection visit</option>
            </select>
          </div>
          <div>
            <Label htmlFor="pmc_every">Every (months)</Label>
            <Input id="pmc_every" name="every_months" type="number" min={1} max={120} defaultValue={12} required />
          </div>
          <div>
            <Label htmlFor="pmc_first">First due</Label>
            <Input id="pmc_first" name="first_due" type="date" required />
          </div>
          <div>
            <Label htmlFor="pmc_lead">Create it this many days before</Label>
            <Input id="pmc_lead" name="lead_days" type="number" min={0} max={120} defaultValue={14} />
          </div>
          <div>
            <Label htmlFor="pmc_contractor">Usual contractor</Label>
            <select id="pmc_contractor" name="contractor_id" className="mt-1 min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm">
              <option value="">None</option>
              {contractors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="pmc_staff">Staff member responsible</Label>
            <select id="pmc_staff" name="assignee_staff_id" className="mt-1 min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm">
              <option value="">Nobody yet</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" size="sm" disabled={busy}>
              Add schedule
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setCustom(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
