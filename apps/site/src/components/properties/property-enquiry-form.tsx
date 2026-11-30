"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { platformGet, platformPost, PUBLIC_API } from "@/lib/platform-client";

interface Slot {
  id: string;
  label: string;
}

interface PropertyEnquiryFormProps {
  propertyId: string;
}

export function PropertyEnquiryForm({ propertyId }: PropertyEnquiryFormProps) {
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotId, setSlotId] = useState("");
  const [booked, setBooked] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    platformGet(`${PUBLIC_API.viewings}?property_id=${encodeURIComponent(propertyId)}`)
      .then((r) => (r.ok ? r.json() : { slots: [] }))
      .then((d: { slots?: Slot[] }) => {
        if (!cancelled) setSlots(Array.isArray(d.slots) ? d.slots : []);
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [propertyId]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatus("loading");
    const formData = new FormData(e.currentTarget);

    const details = {
      name: formData.get("name"),
      email: formData.get("email"),
      phone: formData.get("phone"),
      message: formData.get("message"),
      alerts: formData.get("alerts") === "on",
    };
    setErrorText(null);
    try {
      if (slotId) {
        const res = await platformPost(PUBLIC_API.viewings, { ...details, slot_id: slotId });
        const data = (await res.json().catch(() => ({}))) as { when?: string; error?: string };
        if (!res.ok) {
          setErrorText(data.error ?? null);
          throw new Error("Failed");
        }
        setBooked(data.when ?? null);
      } else {
        const res = await platformPost(PUBLIC_API.enquiries, { ...details, property_id: propertyId });
        if (!res.ok) throw new Error("Failed");
      }
      setStatus("success");
      (e.target as HTMLFormElement).reset();
    } catch {
      setStatus("error");
    }
  }

  if (status === "success") {
    return (
      <p className="mt-4 rounded-md bg-green-50 p-4 text-sm text-green-800">
        {booked
          ? `You're booked in for ${booked}. We've emailed you the details.`
          : "Thank you — we will be in touch shortly."}
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 space-y-4">
      <div>
        <Label htmlFor="name">Name</Label>
        <Input id="name" name="name" required />
      </div>
      <div>
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" required />
      </div>
      <div>
        <Label htmlFor="phone">Phone</Label>
        <Input id="phone" name="phone" type="tel" />
      </div>
      {slots.length > 0 && (
        <div>
          <Label htmlFor="viewing_slot">Book a viewing (optional)</Label>
          <select
            id="viewing_slot"
            value={slotId}
            onChange={(e) => setSlotId(e.target.value)}
            className="mt-1 flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">Just send a message</option>
            {slots.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      )}
      <div>
        <Label htmlFor="message">Message{slotId ? " (optional)" : ""}</Label>
        <Textarea id="message" name="message" rows={4} required={!slotId} />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="alerts" className="mt-1" />
        <span>Email me when similar homes come up</span>
      </label>
      <p className="text-xs text-muted-foreground">
        We use these details to reply about this property and arrange viewings. See our{" "}
        <Link href="/legal/privacy" className="underline hover:text-primary">
          Privacy Notice
        </Link>
        .
      </p>
      {status === "error" && (
        <p className="text-sm text-red-600">{errorText ?? "Something went wrong. Please try again."}</p>
      )}
      <Button type="submit" className="w-full" disabled={status === "loading"}>
        {status === "loading" ? "Sending…" : slotId ? "Book viewing" : "Send enquiry"}
      </Button>
    </form>
  );
}
