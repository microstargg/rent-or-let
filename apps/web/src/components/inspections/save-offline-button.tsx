"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { savePagesOffline } from "@/components/pwa/service-worker";

/** Stores these inspections (and their photos) on the phone so they open with no signal. */
export function SaveOfflineButton({ ids }: { ids: string[] }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [saved, setSaved] = useState(0);
  if (!ids.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          try {
            setSaved(await savePagesOffline(["/inspections", ...ids.map((id) => `/inspections/${id}`)]));
            setState("done");
          } catch {
            setState("error");
          }
        }}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium hover:bg-muted disabled:opacity-60"
      >
        <Download className="h-4 w-4" />
        {state === "busy" ? "Saving…" : `Save ${ids.length} for offline`}
      </button>
      <span className="text-xs text-muted-foreground" role="status">
        {state === "done"
          ? `Saved ${Math.max(0, saved - 1)} inspection${saved - 1 === 1 ? "" : "s"} on this phone.`
          : state === "error"
            ? "Couldn't save here. Install the app to your home screen and try again."
            : "Opens them with no signal. Anything you open is saved too."}
      </span>
    </div>
  );
}
