const CACHE = "quicksnap-v2";
const SHELL = [
  "/",
  "/index.html",
  "/style.css",
  "/app.js",
  "/infinite-hole.js",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  // Never cache API or file previews/downloads
  if (url.pathname.startsWith("/api/")) return;
  if (url.pathname.includes("/transfer/")) return;
  // Cache-first for shell assets
  if (SHELL.some((p) => url.pathname === p || url.pathname.endsWith(p))) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
    return;
  }
  // Network-first for navigation, fallback to cache
  if (e.request.mode === "navigate") {
    e.respondWith(
      fetch(e.request).catch(() => caches.match("/index.html"))
    );
  }
});
