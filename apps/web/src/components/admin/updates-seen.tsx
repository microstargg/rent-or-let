"use client";

import { useEffect } from "react";
import { UPDATES_SEEN_KEY } from "@/lib/platform-updates";

export const UPDATES_SEEN_EVENT = "letflow:updates-seen";

export function readSeenUpdate(): string | null {
  try {
    return window.localStorage.getItem(UPDATES_SEEN_KEY);
  } catch {
    return null;
  }
}

export function markUpdateSeen(id: string) {
  try {
    window.localStorage.setItem(UPDATES_SEEN_KEY, id);
  } catch {
    // Private mode or blocked storage: the bell just keeps showing it.
  }
  window.dispatchEvent(new Event(UPDATES_SEEN_EVENT));
}

/** Opening the What's new page counts as reading the latest update. */
export function MarkUpdatesSeen({ id }: { id: string }) {
  useEffect(() => {
    markUpdateSeen(id);
  }, [id]);
  return null;
}
