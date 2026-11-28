// sw.js — offline support for Time & Growth.
// - Never touches cross-origin requests or /api/* (sync stays live and uncached).
// - Pages: network-first so a deploy reaches users on the next load, with the
//   cached copy as offline fallback.
// - Assets: stale-while-revalidate — instant from cache, refreshed in background.
const VERSION = "tg-sw-v1";
const ASSETS = [
  "./",
  "index.html",
  "favicon.svg",
  "manifest.webmanifest",
  "styles.css",
  "styles2.css",
  "icons.js",
  "globe.js",
  "app.js",
  "home.js",
  "tasks.js",
  "calendar.js",
  "routines-projects.js",
  "focus-analytics.js",
  "assistant-planner.js",
  "settings-profile.js",
  "grades.js",
  "sync.js",
  "boot.js",
  "sync-config.json",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.all(ASSETS.map((a) => cache.add(a).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // sync API + workers.dev stay direct
  if (url.pathname.includes("/api/")) return;

  const isPage = req.mode === "navigate" || (req.headers.get("accept") || "").includes("text/html");
  if (isPage) {
    e.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(VERSION);
        cache.put("./index.html", fresh.clone());
        return fresh;
      } catch (err) {
        const cache = await caches.open(VERSION);
        return (await cache.match("./index.html")) || (await cache.match("./")) || Response.error();
      }
    })());
    return;
  }

  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = await cache.match(req);
    const refresh = fetch(req).then((res) => {
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    return cached || (await refresh) || Response.error();
  })());
});
