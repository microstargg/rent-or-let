"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

/** Adds a routine inspection schedule to every let property that doesn't have one. */
export function RoutineInspectionsButton({ staff }: { staff: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!open) {
    return (
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        Routine inspections for all lets
      </Button>
    );
  }
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setBusy(true);
        const res = await fetch("/api/admin/schedules", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "routine_inspections_for_all",
            every_months: Number(fd.get("every_months")),
            assignee_staff_id: (fd.get("assignee") as string) || null,
          }),
        });
        setBusy(false);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setMsg(data.error ?? "Could not add them");
          return;
        }
        setMsg(data.added ? `Added to ${data.added} properties` : "Every let property already has one");
        router.refresh();
      }}
    >
      <label className="text-sm">
        <span className="block text-xs text-muted-foreground">Every</span>
        <select name="every_months" defaultValue="6" className="h-9 rounded-md border bg-background px-2 text-sm">
          <option value="3">3 months</option>
          <option value="4">4 months</option>
          <option value="6">6 months</option>
          <option value="12">12 months</option>
        </select>
      </label>
      <label className="text-sm">
        <span className="block text-xs text-muted-foreground">Inspector</span>
        <select name="assignee" className="h-9 rounded-md border bg-background px-2 text-sm">
          <option value="">Nobody yet</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <Button size="sm" type="submit" disabled={busy}>
        Add
      </Button>
      <Button size="sm" type="button" variant="ghost" onClick={() => setOpen(false)}>
        Close
      </Button>
      {msg && <p className="w-full text-sm text-muted-foreground">{msg}</p>}
    </form>
  );
}
