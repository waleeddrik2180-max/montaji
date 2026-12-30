// يفتح البرنامج بدون نت. ملفات البرنامج نفسها تنزل كلها مع بعض وتنحفظ كنسخة وحدة: يا كلها جديدة يا كلها قديمة، ما تختلط لو قطع النت
// القائمة يكتبها tools/stamp.mjs
const VERSION = "ImviUPUS", CODE = {
 "./": "sha256-OvHQVR3IccqLfLvjUiJWRTtC8TeuaLxzChhIKKhW4RA=",
 "index.html": "sha256-OvHQVR3IccqLfLvjUiJWRTtC8TeuaLxzChhIKKhW4RA=",
 "css/app.css": "sha256-IEa5EOkeBCldEtQV9bNevOpZc7FdsaD9Ats4XPo8Elg=",
 "js/ai.js": "sha256-fUPdAhC13JFuFPtPOdRDTm97TXaLfK6JzK3GQkvRqf8=",
 "js/app.js": "sha256-wfHQNFXKWkEiH871t+lz+R5ofTAs7vV3x0MFtwKtmlM=",
 "js/cards.js": "sha256-+pO3Vw6MlUIMPPRoCpobOG2AT1njoy5OSrRhTkcV5Sk=",
 "js/clip.frag.js": "sha256-AXDtbX7L9Oumn71r2GGaatwWRwBIYn7ro3h31qyGCu8=",
 "js/dsp.js": "sha256-b7uVniJcNkxHIAqhwIupaToSll8nxaoZkoqHD0qE5bo=",
 "js/export.js": "sha256-lVx+8bMrVSL+aywiaBRExjiCAWfS+Mq+k2iD0kzBU5o=",
 "js/fx.js": "sha256-NTZRFSfGA74z1CPivUola0xglawGxcqUYYn/NePTQR4=",
 "js/guide.js": "sha256-O0/efB5cpiGz02YxenfNal470kr632r7A4kZv+pVeuY=",
 "js/lists.js": "sha256-ORoHdAwZKO27vCd7XsYsCNo3MKfOFxTKrd8S7GeJD3s=",
 "js/main.js": "sha256-fVFCSjMWwSZk2Tyi590Kofhsl34oZPRW0oA2uFlWXYU=",
 "js/media.js": "sha256-d11pmmTzdD/h8LBxzwt5r0xTngbqhHuD2AmRn1/rlBU=",
 "js/mix.js": "sha256-5G28ploa68t9/y77rFwEC9qnJCJZWx4tLxIMy3Ec7v8=",
 "js/mp4.js": "sha256-7Vc6QWMimHBXfVh5yT9ej5gcHtUPtQ0rN1oYs85oZZM=",
 "js/panels.js": "sha256-oeUQZxAe1Wmnh9ezvC6OPcFereGlKv3t7zN8+60MBUQ=",
 "js/player.js": "sha256-FhPmX5wccemkXuLY0ybkCTlPPSLbCAiaT4dUD4a8CcI=",
 "js/project.js": "sha256-UrTl8oJ51Y5Q57/uy279UdqQfDg6m8StquzZO9dX9J4=",
 "js/share.js": "sha256-lIyvp2ISeE3tujcPN+sU3585YnUxG6kK8mt7d2lzgoA=",
 "js/stage.js": "sha256-8cKY1/f1HpZx8/Zuy3xL1BhT4+L/JQVJyLRzVQ/eJdo=",
 "js/store.js": "sha256-6uYMTzpp4RkgzEAC7x+SYd6W+k2q8Zx2Tqg47Y+1Xxk=",
 "js/text.js": "sha256-1pjIhqnQ/nmrslBNV0mdDVWYgDFqL5oPAmRUDZnNVuo=",
 "js/timeline.js": "sha256-oaR7SnwryplenrXHA1chbGb8D06Ljh1w6q2xJGQi28I=",
 "js/tour.js": "sha256-afKatjBDLll+goybpRvuli8KsfSKqtNxTkJdjuSzq/o=",
 "js/ui.js": "sha256-yyLCv1L2GOB6xa2Ise/zobhi9KtaXjomrvsQqNJXmkw=",
 "js/view.js": "sha256-Tw/e2jIyT4f2V3+uTP7DguwIlACLonqSy/sVX5VjRDI=",
 "js/voices.js": "sha256-VaonoIwK5mOEtKQ/5+pEXVoEWIKL9qz1oj0QqWwPRGE="
};
const NOW = "montaji-code-" + VERSION, KEEP = "montaji-1", FIXED = /\.(ttf|mp3|mp4|wav|png|webp)$/, LOOSE = { ignoreSearch: true, ignoreVary: true };
addEventListener("install", (e) => {
  skipWaiting();
  e.waitUntil(caches.open(NOW).then((c) => Promise.all(Object.entries(CODE).map(async ([u, integrity]) => {
    const r = await fetch(u, { cache: "no-cache", integrity });  // بصمة غلط أو انقطاع: يفشل التركيب كله وتبقى النسخة القديمة شغالة
    if (!r.ok) throw Error(u);
    await c.put(u, r);
  }))));
});
addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("montaji-code-") && k !== NOW).map((k) => caches.delete(k)))).then(() => clients.claim())));
// أول زيارة: الخط والصور نزلت قبل ما يشتغل هذا الملف، فالصفحة تعطينا قائمتها ونحفظها
addEventListener("message", (e) => e.waitUntil(caches.open(KEEP).then((c) => Promise.all(e.data.filter((u) => new URL(u, location).origin === location.origin && FIXED.test(new URL(u, location).pathname)).map(async (u) => (await c.match(u, LOOSE)) || c.add(u).catch(() => {}))))));
addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(caches.open(NOW).then((c) => c.match(e.request, LOOSE)).then((r) => r ?? other(e.request, FIXED.test(url.pathname))));
});
/** الخطوط والأصوات والصور ما تتغير، فتجي من المحفوظ على طول. والباقي من النت، وإذا انقطع فالمحفوظ */
async function other(q, fixed) {
  const c = await caches.open(KEEP), old = await c.match(q, LOOSE);
  if (old && fixed) return old;
  try { const r = await fetch(q); if (r.ok) c.put(q, r.clone()); return r; } catch (x) { if (old) return old; throw x; }
}
