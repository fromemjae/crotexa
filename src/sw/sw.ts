/// <reference lib="webworker" />
/*
 * Cortexa service worker: offline app shell. Authored in TypeScript; scripts/postexport.ts
 * strips the types (Node's built-in stripper) and writes dist/sw.js with the build id and
 * precache list filled in.
 * - Navigations: network first, fall back to the cached shell (SPA: every route is index.html).
 * - Hashed build assets (/_expo/static/*), fonts and versioned parsers (/vendor/<pkg>-<ver>/,
 *   cached on first use so files can be read offline): cache first (immutable).
 * - Everything else same-origin: stale-while-revalidate.
 * - Push: shows the notification and opens its screen on tap (texts: src/push/messages.ts).
 * - Cross-origin requests (Supabase, AI relays) are never cached here: data lives in IndexedDB.
 */
export {};
declare const self: ServiceWorkerGlobalScope;
declare const __PRECACHE__: string[];

const BUILD_ID: string = "__BUILD_ID__";
const BASE: string = "__BASE_URL__";
const SHELL_CACHE = `cortexa-shell-${BUILD_ID}`;
const ASSET_CACHE = "cortexa-assets-v1";
const PRECACHE: string[] = __PRECACHE__;
const SHELL_URL = `${BASE}/index.html`;

self.addEventListener("install", (event: ExtendableEvent) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event: ExtendableEvent) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith("cortexa-shell-") && k !== SHELL_CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

async function networkFirstShell(req: Request): Promise<Response> {
  try {
    const res = await fetch(req);
    const copy = res.clone();
    void caches.open(SHELL_CACHE).then((c) => c.put(SHELL_URL, copy));
    return res;
  } catch {
    return (await caches.match(SHELL_URL, { ignoreSearch: true })) ?? Response.error();
  }
}

async function cacheFirst(req: Request): Promise<Response> {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    const copy = res.clone();
    void caches.open(ASSET_CACHE).then((c) => c.put(req, copy));
  }
  return res;
}

async function staleWhileRevalidate(req: Request): Promise<Response> {
  const hit = await caches.match(req);
  const network = fetch(req)
    .then((res) => {
      if (res.ok) {
        const copy = res.clone();
        void caches.open(SHELL_CACHE).then((c) => c.put(req, copy));
      }
      return res;
    })
    .catch(() => hit ?? Response.error());
  return hit ?? network;
}

self.addEventListener("fetch", (event: FetchEvent) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") return event.respondWith(networkFirstShell(req));
  const immutable = url.pathname.includes("/_expo/static/") || url.pathname.includes("/vendor/") || /\.(ttf|woff2?)$/.test(url.pathname);
  event.respondWith(immutable ? cacheFirst(req) : staleWhileRevalidate(req));
});

self.addEventListener("message", (event: ExtendableMessageEvent) => {
  if (event.data === "SKIP_WAITING") void self.skipWaiting();
});

/** Only same-app paths are opened, whatever a push says. */
function appUrl(path: unknown): string {
  const safe = typeof path === "string" && /^\/(?!\/)/.test(path) ? path : "/";
  return new URL(`${BASE}${safe}`, self.location.origin).href;
}

self.addEventListener("push", (event: PushEvent) => {
  let data: { title?: string; body?: string; url?: string; tag?: string } = {};
  try {
    data = (event.data?.json() ?? {}) as typeof data;
  } catch {
    // Unreadable payload: still show something (iOS revokes permission for silent pushes).
  }
  event.waitUntil(
    self.registration.showNotification(data.title ?? "Cortexa", {
      body: data.body ?? "Open the app to keep studying.",
      tag: data.tag,
      icon: `${BASE}/icons/icon-192.png`,
      data: { url: data.url ?? "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event: NotificationEvent) => {
  event.notification.close();
  const url = appUrl((event.notification.data as { url?: unknown } | null)?.url);
  event.waitUntil(
    (async () => {
      const open = (await self.clients.matchAll({ type: "window", includeUncontrolled: true }))[0];
      if (!open) return void (await self.clients.openWindow(url));
      // The app routes itself (no reload, so a running generation isn't interrupted).
      open.postMessage({ type: "OPEN_URL", path: url.slice(self.location.origin.length + BASE.length) || "/" });
      await open.focus().catch(() => undefined); // after the message, so a refused focus can't lose it
    })(),
  );
});
