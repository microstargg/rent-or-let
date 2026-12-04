"use client";

import { useEffect } from "react";

/** Registers the offline service worker (production only, so dev builds never go stale). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  return null;
}

/** Drop everything the app stored for offline use (on sign-out). Unsynced inspection edits are kept. */
export async function clearOfflineCaches() {
  try {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith("lf-")).map((n) => caches.delete(n)));
  } catch {
    // no Cache API (old browser or private mode)
  }
}

/** Ask the service worker to store these inspection pages (and their photos) for offline use. */
export function savePagesOffline(urls: string[]): Promise<number> {
  return new Promise((resolve, reject) => {
    if (!("serviceWorker" in navigator)) return reject(new Error("unsupported"));
    navigator.serviceWorker.ready
      .then((reg) => {
        const worker = reg.active;
        if (!worker) return reject(new Error("not ready"));
        const channel = new MessageChannel();
        const timer = setTimeout(() => reject(new Error("timeout")), 120_000);
        channel.port1.onmessage = (e) => {
          clearTimeout(timer);
          resolve(Number(e.data?.saved) || 0);
        };
        worker.postMessage({ type: "save-pages", urls }, [channel.port2]);
      })
      .catch(reject);
  });
}
