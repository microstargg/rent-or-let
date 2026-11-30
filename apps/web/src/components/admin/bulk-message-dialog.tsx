"use client";

import { useEffect, useState } from "react";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface Template {
  id: string;
  name: string;
  subject: string;
  body: string;
}

const AUDIENCE_LABEL: Record<string, string> = {
  tenants_all: "All current tenants",
  tenants_property: "Tenants at one property",
  tenants_postcode: "Tenants in a street or postcode",
  tenants_arrears: "Tenants with rent overdue",
  landlords_all: "All landlords with a property",
};

/** "Message" on the Renters and Landlords pages: one message to a group, from a saved template or new. */
export function BulkMessageDialog({
  audiences,
  properties = [],
  templates,
  smsAvailable,
  label = "Message",
}: {
  audiences: string[];
  properties?: { id: string; address: string }[];
  templates: Template[];
  smsAvailable: boolean;
  /** Button text, e.g. "Message tenants". */
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [audience, setAudience] = useState(audiences[0] ?? "tenants_all");
  const [propertyId, setPropertyId] = useState(properties[0]?.id ?? "");
  const [postcode, setPostcode] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [sms, setSms] = useState(false);
  const [saveAs, setSaveAs] = useState("");
  const [count, setCount] = useState<{ count: number; withEmail: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!open) return;
    const sp = new URLSearchParams({ audience });
    if (audience === "tenants_property" && propertyId) sp.set("property_id", propertyId);
    if (audience === "tenants_postcode") sp.set("postcode", postcode);
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/admin/messages?${sp}`, { signal: ctrl.signal })
        .then((r) => r.json())
        .then((d) => setCount(typeof d.count === "number" ? d : null))
        .catch(() => null);
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [open, audience, propertyId, postcode]);

  async function send() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/admin/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "send",
        audience,
        property_id: audience === "tenants_property" ? propertyId : null,
        postcode: audience === "tenants_postcode" ? postcode : null,
        subject,
        body,
        sms,
        save_template_as: saveAs.trim() || null,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setConfirming(false);
    if (!res.ok) {
      setError(data.error ?? "Nothing was sent. Please try again.");
      return;
    }
    const parts = [`Sent to ${data.emailed} by email`];
    if (data.texted) parts.push(`${data.texted} by text`);
    if (data.noContact) parts.push(`${data.noContact} had no email address`);
    if (data.failed?.length) parts.push(`${data.failed.length} failed`);
    setResult(`${parts.join(", ")}. Each one is on the person's Emails tab.`);
  }

  function reset() {
    setResult(null);
    setError(null);
    setSubject("");
    setBody("");
    setSaveAs("");
    setConfirming(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="min-h-11 gap-2">
          <Mail className="h-4 w-4" aria-hidden />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Send a message</DialogTitle>
          <DialogDescription>
            Each person gets their own email. Use {"{first_name}"}, {"{property_address}"} and {"{agency_name}"} to personalise it.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="space-y-3">
            <p className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">{result}</p>
            <Button type="button" onClick={() => setOpen(false)}>
              Done
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <Label htmlFor="bm_audience">Send to</Label>
              <select
                id="bm_audience"
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm"
              >
                {audiences.map((a) => (
                  <option key={a} value={a}>
                    {AUDIENCE_LABEL[a] ?? a}
                  </option>
                ))}
              </select>
            </div>
            {audience === "tenants_property" && (
              <div>
                <Label htmlFor="bm_property">Property</Label>
                <select
                  id="bm_property"
                  value={propertyId}
                  onChange={(e) => setPropertyId(e.target.value)}
                  className="mt-1 min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm"
                >
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.address}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {audience === "tenants_postcode" && (
              <div>
                <Label htmlFor="bm_postcode">Street name or start of postcode</Label>
                <Input id="bm_postcode" value={postcode} onChange={(e) => setPostcode(e.target.value)} placeholder="e.g. TS1 4 or Howe Street" />
              </div>
            )}
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {count
                ? `${count.count} ${count.count === 1 ? "person" : "people"}${count.count !== count.withEmail ? `, ${count.withEmail} with an email address` : ""}`
                : "Counting…"}
            </p>

            {templates.length > 0 && (
              <div>
                <Label htmlFor="bm_template">Start from a template</Label>
                <select
                  id="bm_template"
                  defaultValue=""
                  onChange={(e) => {
                    const t = templates.find((x) => x.id === e.target.value);
                    if (t) {
                      setSubject(t.subject);
                      setBody(t.body);
                    }
                  }}
                  className="mt-1 min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm"
                >
                  <option value="">Choose a template</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <Label htmlFor="bm_subject">Subject</Label>
              <Input id="bm_subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
            </div>
            <div>
              <Label htmlFor="bm_body">Message</Label>
              <Textarea
                id="bm_body"
                rows={7}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={"Hi {first_name},\n\nOur office will be closed on..."}
              />
            </div>
            {smsAvailable && (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={sms} onChange={(e) => setSms(e.target.checked)} />
                <span>Also send it as a text (keep it short; texts cost money)</span>
              </label>
            )}
            <div>
              <Label htmlFor="bm_save">Save as a template (optional)</Label>
              <Input id="bm_save" value={saveAs} onChange={(e) => setSaveAs(e.target.value)} placeholder="e.g. Office closed" maxLength={80} />
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            {confirming ? (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950/30">
                <span className="flex-1">Send to {count?.count ?? 0} people now? This can&apos;t be undone.</span>
                <Button type="button" size="sm" onClick={send} disabled={busy}>
                  {busy ? "Sending…" : "Yes, send"}
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                onClick={() => setConfirming(true)}
                disabled={!subject.trim() || !body.trim() || !count?.count}
              >
                Review and send
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
