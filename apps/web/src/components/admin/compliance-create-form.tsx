"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEntityDialogClose } from "@/components/admin/admin-entity-dialog";

interface ReadSuggestion {
  type: string | null;
  issuedAt: string | null;
  expiresAt: string | null;
  expiryWorkedOut: boolean;
  reference: string | null;
  engineer: string | null;
  result: "pass" | "fail" | "unknown";
  rating: string | null;
  problems: string | null;
  propertyAddress: string | null;
  warnings: string[];
}

const NEVER_READ = new Set(["right_to_rent"]);

function postcodeOf(text: string | null | undefined): string | null {
  const m = (text ?? "").toUpperCase().match(/\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/);
  return m ? `${m[1]} ${m[2]}` : null;
}

function ukDay(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function ComplianceCreateForm({
  properties,
  aiReading = false,
}: {
  properties: { id: string; label: string }[];
  /** Offer "Read it for me" (AI on and not switched off in Settings). */
  aiReading?: boolean;
}) {
  const router = useRouter();
  const closeDialog = useEntityDialogClose();
  const [propertyId, setPropertyId] = useState(properties[0]?.id ?? "");
  const [type, setType] = useState("gas_safety");
  const [expiresAt, setExpiresAt] = useState("");
  const [issuedAt, setIssuedAt] = useState("");
  const [reference, setReference] = useState("");
  const [reading, setReading] = useState(false);
  const [read, setRead] = useState<ReadSuggestion | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const isLicence = type.endsWith("_licence");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canRead = aiReading && Boolean(file) && !NEVER_READ.has(type);

  async function readIt() {
    if (!file) return;
    setReading(true);
    setReadError(null);
    setRead(null);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("type", type);
      const res = await fetch("/api/admin/ai/read-document", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as { suggestion?: ReadSuggestion; error?: string };
      if (!res.ok || !data.suggestion) {
        setReadError(data.error ?? "Couldn't read that document. Fill it in by hand.");
        return;
      }
      const s = data.suggestion;
      setRead(s);
      if (s.type) setType(s.type);
      if (s.expiresAt) setExpiresAt(s.expiresAt);
      if (s.issuedAt) setIssuedAt(s.issuedAt);
      if (s.reference) setReference(s.reference);
    } finally {
      setReading(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!propertyId) {
      setError("Select a property");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("property_id", propertyId);
      form.set("type", type);
      if (expiresAt) form.set("expires_at", expiresAt);
      if (issuedAt) form.set("issued_at", issuedAt);
      if (reference) form.set("reference", reference);
      if (file) form.set("file", file);
      if (read) {
        form.set(
          "read_note",
          JSON.stringify({ engineer: read.engineer, result: read.result, rating: read.rating, problems: read.problems })
        );
      }
      const res = await fetch("/api/admin/compliance", { method: "POST", body: form });
      if (!res.ok) {
        setError("Could not save certificate");
        return;
      }
      setExpiresAt("");
      setIssuedAt("");
      setReference("");
      setFile(null);
      setRead(null);
      router.refresh();
      closeDialog?.();
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="sm:col-span-2">
        <Label htmlFor="property">Property</Label>
        <select
          id="property"
          required
          value={propertyId}
          onChange={(e) => setPropertyId(e.target.value)}
          className="mt-1.5 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">Select property…</option>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <Label htmlFor="type">Certificate type</Label>
        <select
          id="type"
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="mt-1.5 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="gas_safety">Gas safety</option>
          <option value="eicr">EICR</option>
          <option value="epc">EPC</option>
          <option value="smoke_co">Smoke/CO</option>
          <option value="right_to_rent">Right to Rent</option>
          <option value="deposit_pi">Deposit PI</option>
          <option value="rra_info_sheet">RRA info sheet</option>
          <option value="written_terms">Written terms</option>
          <option value="hmo_licence">HMO licence</option>
          <option value="selective_licence">Selective licence</option>
          <option value="additional_licence">Additional HMO licence</option>
          <option value="other">Other</option>
        </select>
      </div>
      <div>
        <Label htmlFor="expires">Expiry date</Label>
        <Input
          id="expires"
          type="date"
          className="mt-1.5"
          value={expiresAt}
          onChange={(e) => setExpiresAt(e.target.value)}
        />
      </div>
      {(isLicence || read) && (
        <div className="sm:col-span-2">
          <Label htmlFor="reference">{isLicence ? "Licence number and conditions" : "Certificate number"}</Label>
          <Input
            id="reference"
            className="mt-1.5"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder={isLicence ? "e.g. HMO/2026/0142, max 5 people in 4 households" : undefined}
          />
        </div>
      )}
      {read && (
        <div className="sm:col-span-2">
          <Label htmlFor="issued">Date of the check</Label>
          <Input id="issued" type="date" className="mt-1.5" value={issuedAt} onChange={(e) => setIssuedAt(e.target.value)} />
        </div>
      )}
      <div className="sm:col-span-2">
        <Label htmlFor="file">Document (optional)</Label>
        <Input
          id="file"
          type="file"
          className="mt-1.5"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setRead(null);
            setReadError(null);
          }}
        />
        {canRead && !read && (
          <div className="mt-2">
            <Button type="button" size="sm" variant="outline" disabled={reading} onClick={readIt}>
              {reading ? "Reading…" : "Read the dates for me"}
            </Button>
            <p className="mt-1 text-xs text-muted-foreground">
              AI fills in the type, dates and number from the file. You check them before saving.
            </p>
          </div>
        )}
        {readError && <p className="mt-2 text-sm text-red-700">{readError}</p>}
      </div>
      {read && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950 sm:col-span-2 lg:col-span-4">
          <p className="font-medium">Read from the document. Check these before you save.</p>
          <ul className="mt-1 space-y-0.5">
            {read.issuedAt && <li>Checked on {ukDay(read.issuedAt)}</li>}
            {read.expiresAt && (
              <li>
                Expires {ukDay(read.expiresAt)}
                {read.expiryWorkedOut ? " (worked out from the check date, not printed)" : ""}
              </li>
            )}
            {read.engineer && <li>By {read.engineer}</li>}
            {read.rating && <li>Energy rating {read.rating}</li>}
            {read.result !== "unknown" && <li>Result: {read.result === "pass" ? "satisfactory" : "unsatisfactory"}</li>}
            {read.problems && <li>Problems noted: {read.problems}</li>}
            {read.propertyAddress && <li>Address on the document: {read.propertyAddress}</li>}
          </ul>
          {(() => {
            const onDoc = postcodeOf(read.propertyAddress);
            const picked = postcodeOf(properties.find((p) => p.id === propertyId)?.label);
            return onDoc && picked && onDoc !== picked ? (
              <p className="mt-2 font-medium text-amber-800">
                The postcode on the document ({onDoc}) isn&apos;t the property you picked ({picked}).
              </p>
            ) : null;
          })()}
          {read.warnings.length > 0 && (
            <ul className="mt-2 space-y-0.5 font-medium text-amber-800">
              {read.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-4">
        <Button type="submit" disabled={loading || !properties.length}>
          {loading ? "Saving…" : "Add certificate"}
        </Button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </form>
  );
}
