/*
 * Offline support for the installed app, kept deliberately small.
 *
 * - App code (/_next/static) is cached as it loads, so the app can start with no signal.
 * - Inspection pages (/inspections and /inspections/<id>) are network-first and kept
 *   for offline use. No other signed-in page is stored on the phone.
 * - Photos served by /api/files are kept once seen, so check-in photos show offline.
 * - Signing out clears everything ("clear" message).
 */
const VERSION = "v1";
const STATIC = `lf-static-${VERSION}`;
const PAGES = `lf-pages-${VERSION}`;
const FILES = `lf-files-${VERSION}`;
const KEEP = [STATIC, PAGES, FILES];
const NETWORK_TIMEOUT_MS = 5000;

const OFFLINE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;padding:32px 20px;color:#101418;background:#fff}h1{font-size:22px;margin:0 0 8px}a{color:#1f3f63;font-weight:600}</style></head>
<body><h1>You're offline</h1><p>This page hasn't been saved on this phone. Inspections you've opened before still work offline.</p><p><a href="/inspections">Go to inspections</a></p></body></html>`;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith("lf-") && !KEEP.includes(n)).map((n) => caches.delete(n)));
      await self.clients.claim();
    })()
  );
});

function isInspectionPage(url) {
  return url.pathname === "/inspections" || /^\/inspections\/[0-9a-f-]{36}$/i.test(url.pathname);
}

function isRsc(request, url) {
  return request.headers.get("RSC") === "1" || url.searchParams.has("_rsc");
}

async function networkFirst(request, cacheName, cacheKey) {
  const cache = await caches.open(cacheName);
  try {
    const response = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), NETWORK_TIMEOUT_MS)),
    ]);
    // Only keep real pages, not redirects to the login screen.
    if (response.ok && !response.redirected && response.type === "basic") {
      await cache.put(cacheKey, response.clone());
    }
    return response;
  } catch {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
    return new Response(OFFLINE_HTML, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") await cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request, STATIC));
    return;
  }

  if (/^\/api\/files\/[0-9a-f-]{36}$/i.test(url.pathname) && request.destination === "image") {
    event.respondWith(cacheFirst(request, FILES));
    return;
  }

  if (request.mode === "navigate" && isInspectionPage(url)) {
    event.respondWith(networkFirst(request, PAGES, url.pathname));
    return;
  }

  // In-app navigation to an inspection while offline: fail fast so the browser
  // falls back to a full page load, which the cached page above can answer.
  if (isRsc(request, url) && isInspectionPage(url)) {
    event.respondWith(fetch(request).catch(() => Response.error()));
  }
});

async function savePages(urls) {
  const pages = await caches.open(PAGES);
  const files = await caches.open(FILES);
  let saved = 0;
  for (const raw of urls) {
    try {
      const url = new URL(raw, self.location.origin);
      if (url.origin !== self.location.origin || !isInspectionPage(url)) continue;
      const res = await fetch(url.pathname, { credentials: "same-origin" });
      if (!res.ok || res.redirected) continue;
      const html = await res.clone().text();
      await pages.put(url.pathname, res);
      saved += 1;
      // Photos named in the page (including the check-in's, for comparison).
      const ids = [...new Set(html.match(/\/api\/files\/[0-9a-f-]{36}/gi) ?? [])].slice(0, 300);
      for (const path of ids) {
        if (await files.match(path)) continue;
        const photo = await fetch(path, { credentials: "same-origin" }).catch(() => null);
        if (photo && photo.ok && (photo.headers.get("Content-Type") ?? "").startsWith("image/")) await files.put(path, photo);
      }
    } catch {
      // keep going with the rest
    }
  }
  return saved;
}

self.addEventListener("message", (event) => {
  const data = event.data || {};
  const reply = (msg) => event.ports && event.ports[0] && event.ports[0].postMessage(msg);
  if (data.type === "save-pages" && Array.isArray(data.urls)) {
    event.waitUntil(savePages(data.urls).then((saved) => reply({ ok: true, saved })));
  } else if (data.type === "clear") {
    event.waitUntil(
      caches
        .keys()
        .then((names) => Promise.all(names.filter((n) => n.startsWith("lf-")).map((n) => caches.delete(n))))
        .then(() => reply({ ok: true }))
    );
  }
});
