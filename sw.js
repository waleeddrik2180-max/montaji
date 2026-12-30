// يفتح البرنامج بدون نت: الشبكة أول، وإذا انقطعت النسخة المحفوظة. الخطوط والأصوات ما تتغير فتجي من المحفوظ على طول
const CACHE = "montaji-1", FIXED = /\.(ttf|mp3|wav|png)$/;
addEventListener("install", () => skipWaiting());
addEventListener("activate", (e) => e.waitUntil(clients.claim()));
addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const old = await c.match(e.request, { ignoreSearch: true });
    if (old && FIXED.test(url.pathname)) return old;
    try { const r = await fetch(e.request); if (r.ok) c.put(e.request, r.clone()); return r; } catch (x) { if (old) return old; throw x; }
  }));
});
