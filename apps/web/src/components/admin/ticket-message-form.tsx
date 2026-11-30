"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TicketAiPanel } from "@/components/admin/ticket-ai-panel";
import { cn } from "@/lib/utils";

export function TicketMessageForm({ ticketId, tenantEmail }: { ticketId: string; tenantEmail?: string | null }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [loading, setLoading] = useState(false);
  const [internal, setInternal] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setLoading(true);
    setNote(null);
    const res = await fetch(`/api/admin/tickets/${ticketId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: body, internal }),
    });
    const data = (await res.json().catch(() => ({}))) as { emailed?: boolean };
    if (res.ok) {
      setBody("");
      if (!internal) setNote(data.emailed ? "Sent and emailed to the tenant." : "Saved to the tenant portal. No email was sent.");
    } else {
      setNote("Couldn't send. Try again.");
    }
    router.refresh();
    setLoading(false);
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <div className="inline-flex rounded-lg border bg-muted/30 p-0.5 text-sm" role="radiogroup" aria-label="Who sees this">
        {[
          { value: false, label: "Message tenant" },
          { value: true, label: "Note for the team" },
        ].map((o) => (
          <button
            key={o.label}
            type="button"
            role="radio"
            aria-checked={internal === o.value}
            onClick={() => setInternal(o.value)}
            className={cn(
              "rounded-md px-3 py-1.5",
              internal === o.value ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
      <Textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={3}
        placeholder={
          internal
            ? "Only your team sees this…"
            : tenantEmail
              ? `Emailed to ${tenantEmail}. Their reply comes back here…`
              : "Shown in the tenant portal…"
        }
        className="min-h-[5rem] bg-background"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground hover:text-foreground">AI assist</summary>
          <div className="mt-2">
            <TicketAiPanel ticketId={ticketId} onDraft={setBody} />
          </div>
        </details>
        <Button type="submit" className="min-h-11 w-full sm:w-auto" disabled={loading || !body.trim()}>
          {loading ? "Sending…" : internal ? "Save note" : "Send to tenant"}
        </Button>
      </div>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </form>
  );
}
