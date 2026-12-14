"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/** The agency's private address for emailing bank statement files in. */
export function BankStatementInbox({
  initialAddress,
  available,
}: {
  initialAddress: string | null;
  /** Inbound email is set up for this platform. */
  available: boolean;
}) {
  const [address, setAddress] = useState(initialAddress);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function create(reset = false) {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/admin/bank-feed/inbox${reset ? "?action=reset" : ""}`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMessage(data.error ?? "Something went wrong");
      else {
        setAddress(data.address ?? null);
        if (reset) setMessage("New address made. The old one no longer works.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function copy() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setMessage("Copied");
    } catch {
      setMessage("Select the address and copy it");
    }
  }

  if (!available) return null;

  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <h3 className="font-semibold">Email statements in</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Skip logging in here: email the statement file from your online banking to this address, from your own
        work email. It&apos;s imported just like an upload and we reply with what was matched. Only staff with
        Finance access can use it. Save it as a contact on your phone.
      </p>
      {address ? (
        <>
          <p className="mt-2 break-all rounded-md bg-muted/50 px-2 py-1.5 font-mono text-sm">{address}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => void copy()}>
              Copy address
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => void create(true)} disabled={loading}>
              Make a new address
            </Button>
          </div>
        </>
      ) : (
        <Button type="button" size="sm" className="mt-2" onClick={() => void create()} disabled={loading}>
          {loading ? "Making address…" : "Get my statement email address"}
        </Button>
      )}
      {message && <p className="mt-2 text-sm text-muted-foreground">{message}</p>}
    </div>
  );
}
