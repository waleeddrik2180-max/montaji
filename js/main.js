// الشاشة: يربط المعاينة والتايم لاين والقوائم ببعض
import { P, family } from "./project.js";
import { app } from "./app.js";
import { Timeline, fmt } from "./timeline.js";
import { View } from "./view.js";
import { load_font, all_fonts } from "./text.js";
import * as panels from "./panels.js";
import * as store from "./store.js";
import { export_dialog } from "./share.js";
import { lesson, fetch_clip } from "./tour.js";
import { guide, lesson_card } from "./guide.js";
import { h, icon, button, flat, chips, dialog, toast, write } from "./ui.js";

const $ = (id) => document.getElementById(id), root = $("app"), editor = $("editor");
const RATIOS = { "9:16": [1080, 1920, "شورت وتيك توك"], "16:9": [1920, 1080, "يوتيوب"], "1:1": [1080, 1080, "مربع"], "4:5": [1080, 1350, "انستقرام"] };
const ratio = () => Object.keys(RATIOS).find((k) => RATIOS[k][0] === P.size.x && RATIOS[k][1] === P.size.y) ?? "";

// ---------- مقاس الشاشة: الكيبورد وأشرطة سفاري تغيّره ----------
const vv = window.visualViewport;
function fit() {
  const k = vv && Math.abs(vv.scale - 1) < 0.01;
  root.style.setProperty("--h", (k ? vv.height : innerHeight) + "px");
  root.style.transform = k && vv.offsetTop ? `translateY(${vv.offsetTop}px)` : "";
}
for (const [o, n] of [[vv, "resize"], [vv, "scroll"], [window, "resize"], [window, "orientationchange"]]) o?.addEventListener(n, fit);
fit();
document.addEventListener("gesturestart", (e) => e.preventDefault());  // تكبير الصفحة نفسها بإصبعين يخرب الشاشة
document.addEventListener("dblclick", (e) => e.preventDefault());

// ---------- المحرر ----------
app.setup($("stage"));
const line = new Timeline($("line"), {
  seek: (t) => app.seek(t), stop: () => app.stop(), slide: (t) => { app.time = t; app.redraw(); clock(); },
  trans: (id) => { P.select(id); if (panels.open !== "trans") panels.show("trans"); }, peek: (t) => { app.peek = t; app.redraw(); }, moved: () => {},
});
const view = new View($("view"), $("stage"), { time: () => app.time, dirty: () => app.redraw(), stop: () => app.stop(), edit_text: (c) => { panels.hide(); panels.type(c); } });
const layout = () => {
  const b = $("view"), w = b.clientWidth, t = b.clientHeight, k = Math.min(devicePixelRatio || 1, 3);
  if (!w || !t || app.busy) return;
  view.layout(w, t);
  const s = Math.min(k, 1080 / Math.min(view.w, view.h));
  app.stage.resize(Math.max(2, Math.round(view.w * s)), Math.max(2, Math.round(view.h * s)));
  app.stage.stale = true; app.redraw();
};
new ResizeObserver(layout).observe($("view"));
app.on("layout", layout);

const now = h("b"), all = h("span"), play = flat("play", "تشغيل", () => app.toggle());
const clock = () => { now.textContent = fmt(app.time, true); all.textContent = " / " + fmt(P.duration(), true); };
const undo = flat("undo", "تراجع", () => P.undo()), redo = flat("redo", "إعادة", () => P.redo());
const undo2 = flat("undo", "تراجع", () => P.undo(), "in"), redo2 = flat("redo", "إعادة", () => P.redo(), "in");
const name = h("button.name", { type: "button", "aria-label": "اسم المشروع", onclick: () => { app.stop(); root.classList.add("writing"); layout(); write({ head: "اسم المشروع", value: P.title, done: (s) => { root.classList.remove("writing"); if (s?.trim()) { P.title = s.trim(); P.emit("changed"); } } }); } });
const shape = h("button.ratio", { type: "button", "aria-label": "مقاس الفيديو", onclick: async () => {
  app.stop();
  let v = ratio();
  if (await dialog("مقاس الفيديو", chips(Object.fromEntries(Object.keys(RATIOS).map((k) => [k, `${RATIOS[k][2]} ${k}`])), v, (k) => { v = k; }), [["تم", "ok", "main"]]) && v !== ratio() && v) { P.mark(); P.size = { x: RATIOS[v][0], y: RATIOS[v][1] }; P.touch(); layout(); }
} });
$("top").append(flat("home", "الرئيسية", home), name, undo, redo, shape, h("button.out", { type: "button", "aria-label": "تصدير الفيديو", onclick: export_dialog }, icon("export")));
const tool = (ic, word, label, on) => { const b = flat(ic, label, on); b.append(word); return b; };
$("bar").append(play, h("div.clock", {}, now, all), tool("split", "قص", "قص عند الخط الأبيض", () => app.split()), tool("trash", "حذف", "حذف", () => app.remove()), tool("copy", "نسخة", "نسخة ثانية", () => app.copy()), tool("freeze", "تجميد", "تجميد الصورة", () => app.freeze()), tool("crop", "إطار", "قص إطار الصورة", crop), undo2, redo2);
$("tabs").append(...Object.entries(panels.TABS).map(([k, [ic, t]]) => h("button", { type: "button", "data-tab": k, onclick: () => panels.show(k) }, icon(ic), t)), h("button", { type: "button", onclick: () => { app.stop(); guide(teach); } }, icon("help"), "الشرح"));

const empty = panels.picker("", "plus", "video/*,image/*", (f) => app.add_files(f), "");
empty.id = "empty"; empty.className = ""; empty.querySelector("span:not(.ic)").textContent = "أضف فيديو أو صور";
const full = flat("fit", "معاينة كبيرة", () => { panels.hide(); editor.classList.toggle("full"); });
full.id = "full";
const wait = h("div", { id: "wait", hidden: true }, "يفتح الملفات");
$("view").append(empty, full, wait);

app.on("time", () => { line.time = app.time; line.draw(); clock(); view.update(); if (!app.player.playing) panels.follow(); });
app.on("play", () => { const on = app.player.playing; play.replaceChildren(icon(on ? "pause" : "play")); play.setAttribute("aria-label", on ? "إيقاف" : "تشغيل"); view.busy = on; view.update(); });
app.on("media", () => { line.draw(); app.redraw(); if (panels.open === "media") panels.follow(true); });
app.on("import", () => { wait.hidden = !app.importing; if (!app.importing) panels.hide(); });
app.on("crop", crop);
let was = 0, timer;
P.on("changed", () => {
  const d = P.duration();
  if (!was && d) line.fit();
  was = d;
  if (app.time > d) { app.time = d; line.time = d; }
  empty.hidden = P.clips.length > 0; full.hidden = !P.clips.length;
  undo.disabled = undo2.disabled = !P._undo.length; redo.disabled = redo2.disabled = !P._redo.length;
  name.textContent = P.title; shape.textContent = ratio() || "مقاس";
  if (view.size !== P.size.x + "x" + P.size.y) { view.size = P.size.x + "x" + P.size.y; layout(); }
  clock(); line.draw(); view.update(); app.redraw();
  app.saved = false;
  clearTimeout(timer);
  timer = setTimeout(() => { if (!app.player.playing && !app.busy) app.snap(); app.save(); }, 900);
});
P.on("selection", () => {
  const c = P.selected();
  if (c) line.reveal(c);
  line.draw(); view.update(); panels.follow();
  document.querySelector('[data-tab="edit"]').classList.toggle("hot", !!c);
});
document.addEventListener("visibilitychange", () => { if (document.hidden) { app.stop(); if (!app.saved) app.save(); } });
addEventListener("pagehide", () => { if (!app.saved) app.save(); });

/** قص إطار الصورة: يبين المقطع كامل وفوقه إطار ينسحب */
function crop() {
  if (view.crop) return;
  const s = P.selected(), c = s && family(s) === "video" && !P.info(s).missing ? s : app.target();
  if (!c || P.info(c).missing) return toast("أضف فيديو أو صورة أول");
  app.stop(); panels.hide();
  if (app.time < c.start || app.time >= c.start + c.dur) app.seek(c.start + c.dur / 2);
  P.select(c.id);
  editor.classList.add("cropping");
  app.stage.solo = c.id; layout();
  const end = (keep) => { tools.remove(); $("bar").hidden = false; editor.classList.remove("cropping"); app.stage.solo = -1; view.close_crop(keep); layout(); };
  const tools = h("div", { style: { "grid-area": "tabs", padding: "12px 16px calc(var(--bottom) + 14px)", display: "grid", gap: "12px" } },
    chips(new Map([[0, "حر"], [9 / 16, "9:16"], [16 / 9, "16:9"], [1, "1:1"], [4 / 5, "4:5"]]), 0, (v) => view.crop_ratio(v), "seg"),
    h("div.two", {}, button("تم", "check", () => end(true), "main"), button("إلغاء", "", () => end(false))));
  $("bar").hidden = true;
  editor.append(tools);
  requestAnimationFrame(() => view.open_crop(c, (r) => { if (r === undefined || String(r ?? "") === String(c.crop ?? "")) return; app.edit("crop", (o) => { if (r) o.crop = r; else delete o.crop; }, [c]); }));
}

// ---------- البداية ----------
const teach = () => lesson(line, home);
$("learn").append(lesson_card(teach), button("شرح الأزرار", "help", () => guide(teach)));
$("ratios").append(...Object.entries(RATIOS).map(([k, [w, t, n]]) => h("button", { type: "button", onclick: () => app.create({ x: w, y: t }) }, h("s", { style: { "--w": (w / Math.max(w, t)) * 34 + "px", "--t": (t / Math.max(w, t)) * 34 + "px" } }), n, h("span.num", {}, k))));
app.on("open", () => { all_fonts(); $("home").hidden = true; editor.hidden = false; editor.className = ""; panels.hide(); was = P.duration(); layout(); line.time = 0; line.resize(); line.fit(); P.emit("changed"); });
async function home() {
  app.stop(); panels.hide();
  if (P.clips.length) { app.snap(); await app.save(); }
  P.file = ""; app.stage.clear();
  editor.hidden = true; $("home").hidden = false;
  list();
}
async function list() {
  const ps = (await store.projects().catch(() => [])).filter((p) => p.clips.length);
  $("mine").hidden = !ps.length;
  $("projects").replaceChildren(...ps.map((p) => h("div.project", {}, h("button", { type: "button", onclick: () => app.open(p.id).catch((e) => { console.warn(e); toast("ما قدرت أفتح المشروع"); }) }, p.cover ? h("img", { src: p.cover, alt: "" }) : h("span.blank", {}, icon("media")), h("strong", {}, p.title), h("small", {}, fmt(p.dur) + "، " + new Date(p.at).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "long" }))),
    flat("trash", "احذف " + p.title, async () => { if (await dialog(`تحذف «${p.title}»؟`, "ينحذف المشروع من هنا وما يرجع. الفيديو الأصلي في ألبومك ما ينلمس.", [["احذف", "ok", "red"], ["رجوع", "", "main"]])) { await store.remove(p.id); list(); } }))));
}
list();
/** أول دخول: نعرض عليه الدرس مرة وحدة */
let early;
async function hello() {
  try { if (localStorage.montaji_lesson) return; } catch { return; }
  early = fetch_clip().catch(() => {});
  const v = await dialog("أعلّمك المونتاج؟", h("div.hello", {}, h("img", { src: "img/cup.webp", alt: "" }), h("p", {}, "عندي مقطع قصير فيه غلطة. تقصها وتكتب عليه بيدك، وأنا أمشي معك خطوة خطوة.")), [["ابدأ الدرس", "ok", "main"], ["لا، أعرف", ""]]);
  localStorage.montaji_lesson = 1;
  if (v) teach();
}
hello();
navigator.storage?.persist?.().catch(() => {});
// يفتح بدون نت، والتحديث يوصل كامل: sw.js ينزّل النسخة الجديدة في الخلفية، وإذا جهزت وهو في الشاشة الأولى نفتحها له على طول
const sw = !window.claude && self.origin !== "null" && navigator.serviceWorker;
if (sw) {
  let had = !!sw.controller;  // أول زيارة: ما فيه نسخة قديمة نبدّلها
  sw.addEventListener("controllerchange", () => {
    if (had && editor.hidden && !document.querySelector("dialog") && !sessionStorage.montaji_new) { sessionStorage.montaji_new = 1; location.reload(); }  // مرة وحدة، عشان ما يدور على نفسه
    had = true;
  });
  // أول زيارة: مقطع الدرس ينزل أول، وبعده الحفظ، عشان ما يزاحمه. والخط والصور نزلت قبل ما يشتغل sw.js، فنعطيه قائمتها يحفظها
  Promise.resolve(early).then(() => sw.register("sw.js")).then(() => load_font("Lalezar")).then(() => sw.ready).then((r) => r.active.postMessage(["demo/cup.mp4", "img/cup-joy.webp", ...performance.getEntriesByType("resource").map((e) => e.name)])).catch(() => {});
} else load_font("Lalezar");

// اختصارات الكيبورد لمن يفتحه من الكمبيوتر
addEventListener("keydown", (e) => {
  if (editor.hidden || e.target.closest("input, textarea, dialog")) return;
  const k = e.code, c = e.ctrlKey || e.metaKey;
  const go = k === "Space" ? () => app.toggle() : k === "Delete" || k === "Backspace" ? () => app.remove() : c && k === "KeyZ" ? () => (e.shiftKey ? P.redo() : P.undo()) : c && k === "KeyY" ? () => P.redo() : c && k === "KeyD" ? () => app.copy() : !c && k === "KeyS" ? () => app.split() : null;
  if (go) { e.preventDefault(); go(); }
});
export { app, line, view, P, panels };
