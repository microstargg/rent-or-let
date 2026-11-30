"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEntityDialogClose } from "@/components/admin/admin-entity-dialog";
import type { ContractorAccreditations } from "@/lib/maintenance/contractor-checks";

export interface ContractorFormValues {
  id?: string;
  name?: string;
  trade?: string | null;
  email?: string | null;
  phone?: string | null;
  notes?: string | null;
  accreditations?: ContractorAccreditations;
}

export function ContractorForm({ initial }: { initial?: ContractorFormValues }) {
  const router = useRouter();
  const closeDialog = useEntityDialogClose();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEdit = Boolean(initial?.id);
  const a = initial?.accreditations ?? {};

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const form = e.currentTarget;
    const fd = new FormData(form);
    const payload = {
      name: fd.get("name"),
      trade: fd.get("trade") || null,
      email: fd.get("email") || null,
      phone: fd.get("phone") || null,
      notes: fd.get("notes") || null,
      accreditations: {
        insurance_cover: fd.get("insurance_cover") || null,
        insurance_expires_at: fd.get("insurance_expires_at") || null,
        gas_safe_number: fd.get("gas_safe_number") || null,
        gas_safe_expires_at: fd.get("gas_safe_expires_at") || null,
        electrical_scheme: fd.get("electrical_scheme") || null,
        electrical_number: fd.get("electrical_number") || null,
        electrical_expires_at: fd.get("electrical_expires_at") || null,
      },
    };
    const res = await fetch(
      isEdit ? `/api/admin/contractors/${initial!.id}` : "/api/admin/contractors",
      {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const fallback = isEdit ? "Could not update contractor" : "Could not add contractor";
      setError(data.error ? `${fallback}: ${data.error}` : fallback);
      setLoading(false);
      return;
    }
    router.refresh();
    setLoading(false);
    if (!isEdit) form.reset();
    closeDialog?.();
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
      <div>
        <Label htmlFor="contractor_name">Name</Label>
        <Input id="contractor_name" name="name" required defaultValue={initial?.name ?? ""} />
      </div>
      <div>
        <Label htmlFor="contractor_trade">Trade</Label>
        <Input
          id="contractor_trade"
          name="trade"
          placeholder="e.g. plumbing, electrical"
          defaultValue={initial?.trade ?? ""}
        />
      </div>
      <div>
        <Label htmlFor="contractor_email">Email</Label>
        <Input
          id="contractor_email"
          name="email"
          type="email"
          defaultValue={initial?.email ?? ""}
        />
        <p className="mt-1 text-xs text-muted-foreground">Job assignments are emailed here.</p>
      </div>
      <div>
        <Label htmlFor="contractor_phone">Phone</Label>
        <Input id="contractor_phone" name="phone" defaultValue={initial?.phone ?? ""} />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="contractor_notes">Notes</Label>
        <Input id="contractor_notes" name="notes" defaultValue={initial?.notes ?? ""} />
      </div>
      <fieldset className="grid gap-3 rounded-lg border p-3 sm:col-span-2 sm:grid-cols-2">
        <legend className="px-1 text-sm font-medium">Insurance and registrations</legend>
        <p className="text-xs text-muted-foreground sm:col-span-2">
          We&apos;ll warn you before giving a job to someone whose cover has run out, and list anything expiring in the morning email.
        </p>
        <div>
          <Label htmlFor="contractor_insurance_cover">Public liability cover</Label>
          <Input id="contractor_insurance_cover" name="insurance_cover" placeholder="e.g. £2m" defaultValue={a.insurance_cover ?? ""} />
        </div>
        <div>
          <Label htmlFor="contractor_insurance_expires">Insurance expires</Label>
          <Input id="contractor_insurance_expires" name="insurance_expires_at" type="date" defaultValue={a.insurance_expires_at ?? ""} />
        </div>
        <div>
          <Label htmlFor="contractor_gas_safe">Gas Safe number</Label>
          <Input id="contractor_gas_safe" name="gas_safe_number" inputMode="numeric" defaultValue={a.gas_safe_number ?? ""} />
        </div>
        <div>
          <Label htmlFor="contractor_gas_safe_expires">Gas Safe card expires</Label>
          <Input id="contractor_gas_safe_expires" name="gas_safe_expires_at" type="date" defaultValue={a.gas_safe_expires_at ?? ""} />
        </div>
        <div>
          <Label htmlFor="contractor_electrical_scheme">Electrical scheme</Label>
          <select
            id="contractor_electrical_scheme"
            name="electrical_scheme"
            defaultValue={a.electrical_scheme ?? ""}
            className="mt-1 min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm"
          >
            <option value="">None</option>
            <option value="NICEIC">NICEIC</option>
            <option value="NAPIT">NAPIT</option>
            <option value="ELECSA">ELECSA</option>
            <option value="Stroma">Stroma</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="contractor_electrical_number">Number</Label>
            <Input id="contractor_electrical_number" name="electrical_number" defaultValue={a.electrical_number ?? ""} />
          </div>
          <div>
            <Label htmlFor="contractor_electrical_expires">Expires</Label>
            <Input id="contractor_electrical_expires" name="electrical_expires_at" type="date" defaultValue={a.electrical_expires_at ?? ""} />
          </div>
        </div>
      </fieldset>
      {error && <p className="text-sm text-red-600 sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2">
        <Button type="submit" disabled={loading}>
          {loading ? "Saving…" : isEdit ? "Save changes" : "Add contractor"}
        </Button>
      </div>
    </form>
  );
}
