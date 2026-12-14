"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useEntityDialogClose } from "@/components/admin/admin-entity-dialog";
import {
  JobWhoFields,
  emptyJobWho,
  jobWhoReady,
  type ContractorOption,
  type JobWhoValue,
} from "@/components/admin/job-who-form";
import type { StaffOption } from "@/components/admin/assignee-select";

export function TicketCreateForm({
  properties,
  compact,
  staff = [],
  contractors = [],
  me = null,
}: {
  properties: { id: string; label: string }[];
  compact?: boolean;
  staff?: StaffOption[];
  contractors?: ContractorOption[];
  me?: string | null;
}) {
  const router = useRouter();
  const closeDialog = useEntityDialogClose();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [propertyFilter, setPropertyFilter] = useState("");
  const [giveOut, setGiveOut] = useState(false);
  const [who, setWho] = useState<JobWhoValue>(emptyJobWho(me));

  const filtered = propertyFilter.trim()
    ? properties.filter((p) =>
        p.label.toLowerCase().includes(propertyFilter.trim().toLowerCase())
      )
    : properties;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const res = await fetch("/api/admin/tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        property_id: fd.get("property_id"),
        summary: fd.get("summary"),
        description: fd.get("description"),
        priority: fd.get("priority") || undefined,
        source: fd.get("source") || undefined,
        job:
          giveOut && jobWhoReady(who)
            ? {
                doer: who.doer,
                contractor_id: who.doer === "contractor" ? who.contractorId : null,
                assignee_staff_id: who.staffId || null,
              }
            : undefined,
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Could not create ticket");
      setLoading(false);
      return;
    }
    router.refresh();
    setLoading(false);
    (e.target as HTMLFormElement).reset();
    setPropertyFilter("");
    setGiveOut(false);
    setWho(emptyJobWho(me));
    closeDialog?.();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={compact ? "grid gap-3" : "grid gap-3 rounded-xl border p-4"}
    >
      <div className="space-y-2">
        <Label htmlFor="property_filter">Property</Label>
        <Input
          id="property_filter"
          value={propertyFilter}
          onChange={(e) => setPropertyFilter(e.target.value)}
          placeholder="Filter properties…"
          className="min-h-11"
        />
        <select
          id="property_id"
          name="property_id"
          required
          className="min-h-11 w-full rounded-md border px-3 py-2 text-sm"
        >
          <option value="">Select property</option>
          {filtered.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <Label htmlFor="summary">Summary</Label>
        <Input id="summary" name="summary" required className="min-h-11" />
      </div>
      <div>
        <Label htmlFor="description">Description</Label>
        <Textarea id="description" name="description" rows={3} />
      </div>
      <div>
        <Label htmlFor="priority">Priority</Label>
        <select
          id="priority"
          name="priority"
          className="min-h-11 w-full rounded-md border px-3 py-2 text-sm"
        >
          <option value="">Normal</option>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
      </div>
      <div>
        <Label htmlFor="source">How it came in</Label>
        <select id="source" name="source" defaultValue="phone" className="min-h-11 w-full rounded-md border px-3 py-2 text-sm">
          <option value="phone">Phone call</option>
          <option value="email">Email</option>
          <option value="staff">Office (seen by staff, in person)</option>
        </select>
      </div>
      <div className="rounded-lg border p-3">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={giveOut} onChange={(e) => setGiveOut(e.target.checked)} />
          Give out the job now
        </label>
        {giveOut && (
          <div className="mt-3">
            <JobWhoFields value={who} onChange={setWho} contractors={contractors} staff={staff} me={me} idPrefix="new-ticket" />
          </div>
        )}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button type="submit" className="min-h-11" disabled={loading || (giveOut && !jobWhoReady(who))}>
        {loading ? "Creating…" : giveOut ? (who.doer === "staff" ? "Create ticket and give job" : "Create ticket and send job") : "Create ticket"}
      </Button>
    </form>
  );
}
