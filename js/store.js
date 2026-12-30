// حفظ المشاريع وملفاتها داخل الجوال (IndexedDB). لو المتصفح ما يسمح، البرنامج يكمل بدون حفظ.
let db;
const open = () => (db ??= new Promise((ok, no) => {
  const q = indexedDB.open("montaji", 1);
  q.onupgradeneeded = () => { q.result.createObjectStore("projects", { keyPath: "id" }); q.result.createObjectStore("files"); };
  q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); q.onblocked = () => no(Error("blocked"));
}));
async function run(store, mode, fn) {
  const t = (await open()).transaction(store, mode), q = fn(t.objectStore(store));
  return new Promise((ok, no) => { t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error ?? q?.error); });
}
/** null إذا الحفظ ممنوع هنا */
export const works = () => open().then(() => true, () => false);
export const projects = async () => (await run("projects", "readonly", (s) => s.getAll())).sort((a, b) => b.at - a.at);
export const project = (id) => run("projects", "readonly", (s) => s.get(id));
let keep;
export function put_project(p) {
  keep ??= navigator.storage?.persist?.().catch(() => {});  // يطلب من المتصفح ما يمسح المشاريع إذا امتلى الجوال
  return run("projects", "readwrite", (s) => s.put(p));
}
export const file = (path) => run("files", "readonly", (s) => s.get(path));
export async function put_file(path, f) {
  if (await run("files", "readonly", (s) => s.getKey(path))) return;
  try { await run("files", "readwrite", (s) => s.put(f, path)); }
  catch (e) {  // سفاري أحياناً يرفض ملف الألبوم نفسه ويقبل نسخته
    if (e?.name === "QuotaExceededError" || f.size > 5e8) throw e;
    await run("files", "readwrite", (s) => s.put(new Blob([f], { type: f.type }), path));
  }
}
/** يحذف المشروع والملفات اللي ما يستخدمها غيره */
export async function remove(id) {
  await run("projects", "readwrite", (s) => s.delete(id));
  const used = new Set((await projects()).flatMap((p) => Object.keys(p.media))), keys = await run("files", "readonly", (s) => s.getAllKeys());
  for (const k of keys) if (!used.has(k)) await run("files", "readwrite", (s) => s.delete(k));
}
