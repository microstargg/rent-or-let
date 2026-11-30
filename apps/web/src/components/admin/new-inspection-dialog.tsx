"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface TenancyOption {
  id: string;
  label: string;
  propertyId: string;
}

const TYPES = [
  { value: "move_in", label: "Check-in (move-in)" },
  { value: "interim", label: "Interim" },
  { value: "move_out", label: "Check-out (move-out)" },
] as const;

export function NewInspectionDialog({
  tenancies,
  defaultTenancyId,
  defaultType = "move_in",
  triggerLabel = "New inspection",
  triggerSize = "default",
  staff = [],
  currentStaffId,
}: {
  tenancies: TenancyOption[];
  defaultTenancyId?: string;
  defaultType?: (typeof TYPES)[number]["value"];
  triggerLabel?: string;
  triggerSize?: "sm" | "default";
  /** Who can do the visit. Leave empty to hide the picker. */
  staff?: { id: string; name: string }[];
  currentStaffId?: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [tenancyId, setTenancyId] = useState(defaultTenancyId ?? tenancies[0]?.id ?? "");
  const [type, setType] = useState<(typeof TYPES)[number]["value"]>(defaultType);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState("10:00");
  const [notify, setNotify] = useState(false);
  const [inspectorId, setInspectorId] = useState(
    currentStaffId && staff.some((s) => s.id === currentStaffId) ? currentStaffId : ""
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = tenancies.find((t) => t.id === tenancyId);

  async function create() {
    if (!selected) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/inspections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          property_id: selected.propertyId,
          tenancy_id: selected.id,
          type,
          scheduled_at: date ? new Date(`${date}T${time || "10:00"}:00`).toISOString() : null,
          notify_tenants: notify && Boolean(date),
          inspector_staff_id: inspectorId || null,
        }),
      });
      const row = await res.json().catch(() => ({}));
      if (!res.ok || !row.id) throw new Error(row.error ?? "Could not create inspection");
      const notice = row.notice as
        | { emailed: number; texted: number; warning: string | null; errors: string[] }
        | null
        | undefined;
      if (notice && (notice.warning || (!notice.emailed && !notice.texted))) {
        window.alert(
          [
            notice.emailed || notice.texted
              ? `Notice sent (${notice.emailed} email, ${notice.texted} text).`
              : `Notice not sent${notice.errors[0] ? `: ${notice.errors[0]}` : "."}`,
            notice.warning,
          ]
            .filter(Boolean)
            .join("\n\n")
        );
      }
      setOpen(false);
      router.push(`/inspections/${row.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create inspection");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" size={triggerSize} variant={triggerSize === "sm" ? "outline" : "default"} className={triggerSize === "sm" ? undefined : "min-h-11"}>
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New inspection</DialogTitle>
          <DialogDescription>
            Interim and check-out inspections copy the rooms from the check-in so you can compare
            each item.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label htmlFor="new-insp-tenancy">Tenancy</Label>
            <select
              id="new-insp-tenancy"
              value={tenancyId}
              onChange={(e) => setTenancyId(e.target.value)}
              className="mt-1.5 flex min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              {!tenancies.length && <option value="">No tenancies yet</option>}
              {tenancies.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="new-insp-type">Type</Label>
            <select
              id="new-insp-type"
              value={type}
              onChange={(e) => setType(e.target.value as typeof type)}
              className="mt-1.5 flex min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              {TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          {staff.length > 0 && (
            <div>
              <Label htmlFor="new-insp-who">Who&apos;s doing it</Label>
              <select
                id="new-insp-who"
                value={inspectorId}
                onChange={(e) => setInspectorId(e.target.value)}
                className="mt-1.5 flex min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">Not decided</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id === currentStaffId ? `${s.name} (you)` : s.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="new-insp-date">Date</Label>
              <Input
                id="new-insp-date"
                type="date"
                className="mt-1.5 min-h-11"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="new-insp-time">Time</Label>
              <Input
                id="new-insp-time"
                type="time"
                className="mt-1.5 min-h-11"
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </div>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
            <span>
              Send the tenants written notice of the visit by email (and text, if set up). Tenants need at least
              24 hours&apos; notice.
            </span>
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpen(false)} disabled={loading}>
            Cancel
          </Button>
          <Button type="button" className="min-h-11" onClick={create} disabled={loading || !selected}>
            {loading ? "Creating…" : "Create and open"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
