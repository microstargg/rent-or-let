"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Circle } from "lucide-react";
import type { MoveOutStep } from "@/lib/tenancy/move-out";
import { Button } from "@/components/ui/button";

const MANUAL_KEYS = new Set(["meters", "utilities", "forwarding_address", "keys", "relist"]);

export function MoveOutChecklist({
  tenancyId,
  steps,
  bookCheckout,
}: {
  tenancyId: string;
  steps: MoveOutStep[];
  /** Rendered in place of the "Book checkout" link (the inspection dialog). */
  bookCheckout?: React.ReactNode;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const done = steps.filter((s) => s.done).length;

  async function toggle(step: MoveOutStep) {
    setBusy(step.key);
    await fetch(`/api/admin/tenancies/${tenancyId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "move_out_step", step: step.key, done: !step.done }),
    });
    setBusy(null);
    router.refresh();
  }

  return (
    <div>
      <div className="mb-3 flex items-center gap-3">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-emerald-600" style={{ width: `${Math.round((done / steps.length) * 100)}%` }} />
        </div>
        <span className="text-sm tabular-nums text-muted-foreground">
          {done} of {steps.length} done
        </span>
      </div>
      <ul className="divide-y rounded-xl border bg-card">
        {steps.map((s) => {
          const canTick = !s.automatic && MANUAL_KEYS.has(s.key);
          return (
            <li key={s.key} className="flex items-start gap-3 px-4 py-3">
              {canTick ? (
                <button
                  type="button"
                  disabled={busy === s.key}
                  onClick={() => toggle(s)}
                  aria-label={s.done ? `Untick ${s.label}` : `Tick ${s.label}`}
                  className="mt-0.5 rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                >
                  {s.done ? <CheckCircle2 className="h-5 w-5 text-emerald-700" /> : <Circle className="h-5 w-5 text-muted-foreground" />}
                </button>
              ) : s.done ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-label="Done" />
              ) : (
                <Circle className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-label="Not done" />
              )}
              <div className="min-w-0 flex-1">
                <p className={s.done ? "font-medium text-muted-foreground line-through decoration-1" : "font-medium"}>{s.label}</p>
                <p className="text-sm text-muted-foreground">
                  {s.detail ?? s.hint}
                  {s.automatic && !s.done ? " Ticks itself once it's recorded." : ""}
                </p>
              </div>
              {!s.done && s.key === "checkout_booked" && bookCheckout
                ? bookCheckout
                : s.link &&
                  !s.done && (
                    <Link href={s.link.href} className="shrink-0 text-sm text-primary hover:underline">
                      {s.link.label}
                    </Link>
                  )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function StartMoveOutButton({ tenancyId }: { tenancyId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch(`/api/admin/tenancies/${tenancyId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "move_out_step", step: "start", done: true }),
        });
        setBusy(false);
        router.refresh();
      }}
    >
      Start move-out checklist
    </Button>
  );
}
