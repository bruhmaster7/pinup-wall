// pinup.wall app: keeps the site's shell for offline starts and quick launches.
// Pages: network first, cached copy when offline. App files (PDF reader, icons): cached once.
// Data files: always the newest from the network, the cached copy only when offline. Archive images are never cached here.
const V = "pw-1", SHELL = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/admin") || u.pathname.startsWith("/_blob")) return;
  if (r.mode === "navigate") { e.respondWith(fetch(r).then(res => { const c = res.clone(); caches.open(V).then(x => x.put("/", c)); return res; }).catch(() => caches.match("/"))); return; }
  if (u.pathname.startsWith("/lib/") || u.pathname.startsWith("/icons/")) { e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; }))); return; }
  if (u.pathname.startsWith("/data/")) { e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; }).catch(() => caches.match(r))); }
});
