// القوائم السفلية. كل زر تحت يفتح وحدة، والتعديل يبين على الفيديو على طول
import { P, family, look_parts } from "./project.js";
import { app } from "./app.js";
import * as L from "./lists.js";
import { EFFECTS, FILTERS, VOICES, SOUNDS, find, group_of } from "./fx.js";
import { load_font, sample } from "./text.js";
import { silences, silent, speech_clips, place_captions, spread } from "./ai.js";
import { preview } from "./player.js";
import { STRIP } from "./media.js";
import { cards, square, set_pictures } from "./cards.js";
import { fmt } from "./timeline.js";
import { h, also, icon, button, flat, note, title, slider, chips, check, color, toast, dialog, write, pct, sec, int, sign } from "./ui.js";

export const TABS = {
  media: ["media", "الملفات", "ملفاتك"], audio: ["audio", "الصوت", "الصوت"], text: ["text", "النص", "النصوص"], ai: ["magic", "الذكي", "المونتاج الذكي"],
  fx: ["fx", "المؤثرات", "المؤثرات"], filter: ["filter", "الفلاتر", "الفلاتر"], trans: ["trans", "الانتقالات", "الانتقالات"], edit: ["edit", "التعديل", "التعديل"],
};
const name_of = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
const NAMES = { fx: EFFECTS, filter: name_of(FILTERS), voice: name_of(VOICES), sfx: SOUNDS };
const at = { sound: "sfx", group: {}, sub: {}, quiet: { min: 0.45, sens: 0.35, pad: 0.1 }, cap: "reveal", per: 4, tr: 0.5 };
const $ = (id) => document.getElementById(id);
export let open = "";
let shown = null;

export function show(tab) {
  if (open === tab) return hide();
  open = tab;
  const c = tab === "edit" ? P.selected() : tab === "fx" || tab === "filter" ? app.target() : null;
  if (c && (app.time < c.start || app.time >= c.start + c.dur)) app.seek(c.start + Math.min(0.6, c.dur / 2));  // عشان التعديل يبين قدامه
  $("sheet").hidden = false; $("editor").classList.add("sheeted");
  render();
  app.emit("sheet");
}
export function hide() {
  if (!open) return;
  open = ""; shown = null;
  $("sheet").hidden = true; $("editor").classList.remove("sheeted");
  $("sheet-body").replaceChildren();
  app.emit("sheet");
}
export function render(keep = false) {
  if (!open) return;
  const body = $("sheet-body"), top = body.scrollTop, c = open === "edit" ? P.selected() : null;
  shown = subject();
  $("sheet-title").textContent = c ? { main: P.info(c).type === "image" ? "الصورة" : "الفيديو", overlay: "طبقة فوق الفيديو", audio: "الصوت", text: c.auto ? "كابشن" : "النص" }[c.kind] : TABS[open][2];
  $("sheet-tools").replaceChildren(...(c ? look_tools(c) : ["fx", "filter", "trans"].includes(open) ? [scope()] : []), flat("close", "إغلاق القائمة", hide));
  body.replaceChildren(...PANELS[open]().flat(9).filter(Boolean));
  body.scrollTop = keep ? top : 0;
}
/** المقطع اللي القائمة المفتوحة تتكلم عنه */
const subject = () => (open === "edit" ? P.sel : open === "trans" ? cut()?.id : open === "fx" || open === "filter" ? app.target()?.id : open === "audio" && at.sound === "voice" ? app.target(true)?.id : 0);
/** المؤشر أو التحديد تحرك: نعيد القائمة بس إذا تغير المقطع */
export function follow(force) { if (open && (force || subject() !== shown)) render(true); }

// ---------- قطع مشتركة ----------
export function picker(label, ic, accept, on, cls = "main wide") {
  return h("label.btn." + cls.split(" ").join("."), {}, icon(ic), h("span", {}, label), h("input", { type: "file", multiple: true, accept, onchange: (e) => { const f = [...e.target.files]; e.target.value = ""; on(f); } }));
}
const scope = () => also(check("الكل", app.fill, (v) => { app.fill = v; }), "mini");
/** بحث، ومجموعات، وتحتها النتائج */
function browse(id, groups, cur, hint, draw) {
  const names = NAMES[id], first = Object.keys(groups)[0];
  at.group[id] ??= cur ? group_of(groups, cur) : first;
  const out = h("div"), put = (ks) => out.replaceChildren(ks.length ? draw(ks) : note(`ما لقيت «${q.value}». جرب كلمة ثانية.`));
  const tabs = chips(Object.fromEntries(Object.keys(groups).map((g) => [g, g])), at.group[id], (g) => { at.group[id] = g; put(Object.keys(groups[g])); }, "row");
  const find_on = (v) => { bar.hidden = !v; row.hidden = v; if (v) q.focus(); else { q.value = ""; put(Object.keys(groups[at.group[id]])); } };
  const q = h("input", { type: "search", placeholder: hint, "aria-label": hint, enterkeyhint: "search", onkeydown: (e) => e.key === "Enter" && q.blur(), oninput: () => { const s = q.value.trim(); put(s ? find(s, groups, names) : Object.keys(groups[at.group[id]])); } });
  const bar = h("div.find", { hidden: true }, icon("search", 18), q, flat("close", "إلغاء البحث", () => find_on(false))), row = h("div.groups", {}, flat("search", hint, () => find_on(true)), tabs);
  put(Object.keys(groups[at.group[id]]));
  return [bar, row, out];
}
const pick_names = (ks, names) => Object.fromEntries(["", ...ks].map((k) => [k, k ? names[k] : "بدون"]));

// ---------- الملفات ----------
function thumb(m) {
  if (!m.strip) return h("span.blank", {}, icon(m.type === "audio" ? "audio" : "media"));
  const c = h("canvas", { width: 120, height: 120 }), s = Math.min(m.strip_w, STRIP);
  c.getContext("2d").drawImage(m.strip, (m.strip_w - s) / 2, (STRIP - s) / 2, s, s, 0, 0, 120, 120);
  return c;
}
function media() {
  const list = Object.values(P.media).filter((m) => !/^(sfx\/|لقطة\|)/.test(m.path)).reverse();
  return [picker("إضافة ملفات", "plus", "video/*,image/*", (f) => app.add_files(f)), list.length ? h("div.files", {}, list.map((m) => h("div.file", {}, thumb(m), h("div", {}, h("strong", {}, m.name),
    h("small", {}, m.missing ? (m.busy ? "يتجهز..." : "الملف مفقود") : m.busy ? "يتجهز..." : m.type === "image" ? "صورة" : fmt(m.dur))),
  m.missing && !m.busy ? picker("اختره من جديد", "folder", "video/*,image/*,audio/*", ([f]) => f && app.relink(m.path, f), "") : [
    m.type !== "audio" && flat("layer", "حطه طبقة فوق الفيديو", () => { P.add_media(m, app.time, "overlay"); hide(); }),
    flat("plus", "أضفه للتايم لاين", () => { P.add_media(m, app.time); hide(); })])))
    : note("اختر فيديو أو صور من ألبوم جوالك، وتدخل على التايم لاين ورا بعض.")];
}

// ---------- الصوت ----------
function audio() {
  const seg = chips({ sfx: "أصوات جاهزة", voice: "مؤثرات الصوت" }, at.sound, (k) => { at.sound = k; render(); }, "seg");
  if (at.sound === "voice") return [seg, ...voices()];
  return [seg, picker("إضافة ملف صوت", "plus", "audio/*,video/*", (f) => app.add_files(f, "audio"), "wide"), note("اضغط الاسم تسمعه، و + ينحط عند الخط الأبيض."), ...browse("sfx", L.SFX_GROUPS, "", "ابحث عن صوت", (ks) => h("div.sounds", {}, ks.map((k) => {
    const row = h("div", {}, h("button", { type: "button", onclick: async () => {
      app.stop();
      for (const x of document.querySelectorAll(".sounds .on")) x.classList.remove("on");
      row.classList.add("on");
      const d = await preview(app.player, `sfx/${k}.mp3`).catch(() => 0);
      setTimeout(() => row.classList.remove("on"), d * 1000);
    } }, SOUNDS[k]), flat("plus", "أضف " + SOUNDS[k], () => app.add_sound(k)));
    return row;
  })))];
}
function voices() {
  const c = app.target(true), cur = c?.voice ?? "";
  return [!c && note("حدد مقطع فيه صوت، أو حط الخط الأبيض عليه."), check("على كل المقاطع", app.fill, (v) => { app.fill = v; }), ...browse("voice", L.VOICE_GROUPS, cur, "ابحث: طفل، مغارة، مكالمة...", (ks) => chips(pick_names(ks, NAMES.voice), app.target(true)?.voice ?? "", (k) => {
    const on = app.targets(true), t = app.target(true);
    if (!t) return toast("حدد مقطع فيه صوت أول");
    app.edit("voice", k, on);
    const from = Math.min(Math.max(app.time, t.start), t.start + Math.max(0, t.dur - 1));  // يسمّعك النتيجة على طول
    app.play(from, Math.min(from + 4, t.start + t.dur));
  }))];
}

// ---------- النص ----------
function text_card(props, label, on, cls = {}) {
  const c = h("canvas", { width: 330, height: 148 }), b = h("button", { type: "button", "aria-label": label, onclick: on, ...cls }, c);
  load_font(props.font ?? "Lalezar").then(() => sample(c, props));
  return b;
}
function texts() {
  return [note("اضغط على الشكل اللي يعجبك واكتب."), h("div.samples", {}, Object.entries(L.PRESETS).map(([n, p]) => text_card(p, n, () => add_text(p))))];
}
function add_text(p) {
  app.stop();
  const c = P.add_text(app.time, structuredClone(p));
  hide();
  app.seek(c.start + 0.6);  // بعد حركة الدخول، عشان يبين
  type(c, true);
}
/** يكتب على النص مباشرة والنتيجة تبين على الفيديو. fresh: توه منضاف، فالكتابة جزء من نفس الخطوة */
export function type(c, fresh = false) {
  const root = $("app"), id = c.id;
  let marked = fresh;
  app.stop();
  if (app.time < c.start || app.time >= c.start + c.dur) app.seek(c.start + Math.min(0.6, c.dur / 2));
  root.classList.add("writing"); app.emit("layout");
  write({
    head: c.auto ? "الكابشن" : "النص", value: c.text, lines: 2, hint: "اكتب هنا",
    live: (s) => { if (!marked) { P.mark(); marked = true; } retext(P.get_clip(id), s); P.emit("changed"); },
    done: () => { root.classList.remove("writing"); app.emit("layout"); if (!P.get_clip(id)?.text.trim()) P.delete([id]); },
  });
}
function retext(c, s) {
  c.text = s;
  if (!c.words?.length) return;
  const ws = s.split(/\s+/).filter(Boolean);
  if (ws.length === c.words.length) ws.forEach((w, i) => { c.words[i].w = w; });
  else {  // تغيّر عدد الكلمات: نوزعها على مدة المقطع حسب طولها
    const n = ws.reduce((a, w) => a + w.length + 1, 0);
    let t = 0;
    c.words = ws.map((w) => { const d = ((w.length + 1) / n) * c.dur, o = { w, t, d }; t += d; return o; });
  }
}

// ---------- الذكي ----------
const loud = () => speech_clips().filter((c) => !silent(P.info(c)));
function quiet_cuts() {
  const by = {}, cuts = {}, { min, sens, pad } = at.quiet;
  let sum = 0;
  for (const c of loud()) {
    const rs = (by[c.path] ??= silences(P.info(c), min, sens, pad)), end = c.in + c.dur * c.speed;
    cuts[c.id] = rs;
    for (const [a, b] of rs) sum += Math.max(0, Math.min(b, end) - Math.max(a, c.in)) / c.speed;
  }
  return { cuts, sum };
}
function smart() {
  const q = at.quiet, cs = speech_clips(), go = button("", "split", () => {
    if (!cs.length) return toast("أضف فيديو فيه كلام أول");
    if (cs.some((c) => P.info(c).busy)) return toast("انتظر ثواني، الملفات لسا تتجهز");
    if (!loud().length) return toast("المقطع مسجّل بدون أي صوت. افتح ملفه وتأكد إن فيه كلام.");
    if (cs[0].kind !== "main") return toast("القص التلقائي يشتغل على كلام المسار الرئيسي. حط الفيديو اللي فيه الكلام هناك.");
    const got = P.cut_ranges(quiet_cuts().cuts);
    if (got > 0.01) { app.seek(0); toast(`انحذف ${got.toFixed(1)} ثانية من الصمت`); hide(); } else toast("ما لقيت سكتات أطول من الحد");
  }, "main.wide");
  const tell = () => { const { sum } = quiet_cuts(); go.lastChild.textContent = sum > 0.05 ? `احذف الصمت (${sum.toFixed(1)} ث)` : "احذف الصمت"; };
  go.append(h("span"));
  const set = (k) => (v) => { q[k] = v; tell(); };
  tell();
  return [
    title("حذف الصمت"), note("يقص السكتات ويلصق الكلام ببعضه، والنصوص تتحرك معه."),
    slider("أقصر سكتة تنحذف", q.min, 0.2, 2, 0.05, sec, set("min"), 0.2), slider("الشدة", q.sens, 0, 1, 0.05, pct, set("sens"), 0), slider("هامش قبل وبعد الكلام", q.pad, 0, 0.4, 0.02, sec, set("pad"), 0), go,
    title("كابشن متحرك"), note("اكتب الكلام اللي في المقطع أو الصقه أو قوله بمايك الكيبورد، ويتوزع على أماكن الصوت كلمة كلمة."),
    cap_cards(), slider("كلمات في كل سطر", at.per, 1, 8, 1, int, (v) => { at.per = v; }, 1), button("اكتب الكلام", "text", say, "main.wide"),
  ];
}
let running = 0;
/** أشكال الكابشن تتحرك قدامك */
function cap_cards() {
  const all = Object.entries(L.CAPS).map(([k, [n, p]]) => {
    const c = h("canvas", { width: 330, height: 148 }), words = ["هذا", "شكل", "الكابشن"].map((w, i) => ({ w, t: i * 0.5, d: 0.5 }));
    const b = h("button", { type: "button", role: "radio", "aria-label": n, "aria-checked": String(k === at.cap), onclick: () => { at.cap = k; all.forEach((x) => x.b.setAttribute("aria-checked", String(x.b === b))); } }, c);
    return { b, c, props: { ...p, text: words.map((w) => w.w).join(" "), words, dur: 1.9 } };
  });
  const run = ++running, box = h("div.samples", { role: "radiogroup" }, all.map((x) => x.b));
  load_font("Lalezar").then(() => {
    for (const x of all) x.k = sample(x.c, { ...x.props, cap: "none" }, 1);
    let last = 0;
    const go = (now) => {
      if (run !== running || !box.isConnected) return;
      if (now - last > 40) { last = now; for (const x of all) sample(x.c, x.props, (now / 1000) % 1.9, x.k * 0.86); }
      requestAnimationFrame(go);
    };
    requestAnimationFrame(go);
  });
  return box;
}
function say() {
  if (!speech_clips().length) return toast("أضف فيديو فيه كلام أول");
  const root = $("app");
  root.classList.add("writing"); app.emit("layout");
  write({ head: "الكلام اللي في المقطع", value: P.of("text").filter((c) => c.auto).map((c) => c.text).join(" "), hint: "السلام عليكم، اليوم بنسوي...", lines: 3, ok: "وزّعه", done: (s) => {
    root.classList.remove("writing"); app.emit("layout");
    if (!s?.trim()) return;
    P.mark();
    const y = P.size.y > P.size.x ? 0.24 : 0.36, n = place_captions(spread(s), { ...structuredClone(L.CAPS[at.cap][1]), y, stroke_color: "000000" }, at.per);
    P.touch();
    P.select(P.of("text").find((c) => c.auto)?.id ?? -1);
    hide();
    toast(`انضاف ${n} ${n > 2 && n < 11 ? "أسطر" : "سطر"} كابشن`);
    app.play(0, Math.min(6, P.duration()));
  } });
}

// ---------- المؤثرات والفلاتر ----------
function from_strip(m, t) {
  if (!m?.strip) return square(null);
  const i = Math.min(m.strip_n - 1, Math.max(0, Math.floor((t / Math.max(m.dur, 0.1)) * m.strip_n))), c = h("canvas", { width: m.strip_w, height: STRIP });
  c.getContext("2d").drawImage(m.strip, i * m.strip_w, 0, m.strip_w, STRIP, 0, 0, m.strip_w, STRIP);
  return square(c, m.strip_w, STRIP);
}
function effects(kind) {
  const c = app.target(), fx = kind === "fx", names = NAMES[kind], amt = kind + "_amt";
  if (!c) return [note("أضف فيديو أول، وبعدها اختر من هنا.")];
  const pic = app.stage.still(c);
  if (pic) app.stage.draw(app.time);
  set_pictures(pic ?? from_strip(P.info(c), c.in + Math.max(0, app.time - c.start) * c.speed));
  const power = also(slider("القوة", c[amt] ?? (fx ? 0.6 : 1), 0.05, 1, 0.05, pct, (v) => app.edit(amt, v, app.targets()), 0.05), "mini");
  power.hidden = !c[kind];
  return [power, ...browse(kind, fx ? L.FX_GROUPS : L.FILTER_GROUPS, c[kind], fx ? "ابحث عن مؤثر" : "ابحث عن فلتر",
    (ks) => cards(kind, pick_names(ks, names), app.target()?.[kind] ?? "", (k) => { app.edit(kind, k, app.targets()); power.hidden = !k; }))];
}

// ---------- الانتقالات ----------
/** المقطع اللي ينحط الانتقال قبله: المحدد، أو أقرب قصة للمؤشر */
function cut() {
  const ms = P.of("main");
  if (ms.length < 2) return null;
  const i = ms.findIndex((c) => c.id === P.sel);
  return i >= 0 ? ms[Math.max(i, 1)] : ms.slice(1).reduce((a, c) => (Math.abs(c.start - app.time) < Math.abs(a.start - app.time) ? c : a));
}
function trans() {
  const c = cut(), ms = P.of("main");
  if (!c) return [note("الانتقالات تنحط بين مقطعين. قص الفيديو أو أضف مقطع ثاني.")];
  const a = ms[ms.indexOf(c) - 1];
  set_pictures(from_strip(P.info(a), a.in + a.dur * a.speed - 0.05), from_strip(P.info(c), c.in + 0.05));
  const on = () => (app.fill ? P.of("main").slice(1) : [cut()]), hear = () => { const x = cut(); app.play(Math.max(0, x.start - 0.8), x.start + 0.8); };
  const long = also(slider("المدة", c.trans?.dur ?? at.tr, 0.15, 2, 0.05, sec, (v) => { at.tr = v; app.edit("trans_dur", (m) => { if (m.trans) m.trans.dur = v; }, on()); }, 0.15), "mini");
  long.hidden = !c.trans;
  return [
    long, cards("trans", L.TRANS, c.trans?.type ?? "", (k) => { long.hidden = !k; app.edit("trans", (m) => { if (k) m.trans = { type: k, dur: m.trans?.dur ?? at.tr }; else delete m.trans; }, on()); if (k) hear(); }),
  ];
}

// ---------- التعديل ----------
function look_tools(c) {
  return [flat("copy", "انسخ شكل المقطع", () => { P.copy_look(); toast("انسخ الشكل. حدد مقطع ثاني واضغط الفرشة."); render(true); }), P.look.family === family(c) && flat("brush", "الصق الشكل", async () => {
    const all = look_parts(P.look.family), on = new Set(all);
    if (await dialog("لصق الشكل", h("div", {}, all.map((p) => check(p, true, (v) => (v ? on.add(p) : on.delete(p))))), [["الصق", "ok", "main"], ["رجوع", ""]]) && on.size) { const n = P.paste_look([...on]); toast(n > 1 ? `انلصق على ${n} مقاطع` : "انلصق الشكل"); }
  })].filter(Boolean);
}
function edit() {
  const c = P.selected();
  if (!c) return [note("اضغط على أي مقطع في التايم لاين وتطلع خصائصه هنا.")];
  const f = family(c), set = (k) => (v) => app.edit(k, v), num = (label, k, lo, hi, step, fmt, def) => slider(label, c[k] ?? def, lo, hi, step, fmt, set(k), def), on = (label, k, def = false) => check(label, c[k] ?? def, set(k));
  const place = () => [
    num("الحجم", "scale", 0.1, 5, 0.01, pct, 1), num("الدوران", "rot", -180, 180, 1, (v) => Math.round(v) + "°", 0), num("الشفافية", "opacity", 0, 1, 0.05, pct, 1),
    h("div.two", {}, button("توسيط", "fit", () => app.edit("xy", (o) => { o.x = o.y = 0; })), f === "video" && button("عبّي الشاشة", "layer", () => { app.fill_screen(P.mates()); render(true); }), f === "video" && button("قص إطار الصورة", "crop", () => { hide(); app.emit("crop"); })),
    f === "video" && on("اقلب", "flip"), c.kind === "main" && check("خلفية مضببة بدل الأسود", (c.bg ?? "blur") === "blur", (v) => app.edit("bg", v ? "blur" : "black")),
  ];
  const motion = () => {
    const pick = (label, k, items) => [title(label), chips(items, c[k] ?? "", (v) => { app.edit(k, v); const o = P.selected(); if (v && o) app.play(k === "anim_out" ? Math.max(o.start, o.start + o.dur - 1) : o.start, k === "anim_in" ? Math.min(o.start + 1.2, o.start + o.dur) : k === "loop" ? Math.min(o.start + 3, o.start + o.dur) : o.start + o.dur); })];
    return [pick("الدخول", "anim_in", L.ANIM_IN), pick("الخروج", "anim_out", L.ANIM_IN), pick("حركة مستمرة", "loop", L.LOOPS)];
  };
  const sound = () => {
    const has = P.has_audio(c), image = P.info(c).type === "image";
    return [!image && num("السرعة", "speed", 0.25, 4, 0.05, (v) => +v.toFixed(2) + "×", 1), has && [
      num("مستوى الصوت", "vol", 0, 3, 0.05, pct, 1), num("يدخل بالتدريج", "fade_in", 0, 5, 0.1, sec, 0), num("يطلع بالتدريج", "fade_out", 0, 5, 0.1, sec, 0),
      on("توضيح الصوت", "enhance"), on("إزالة الضوضاء", "denoise"),
      check("اخفضه وقت الكلام", c.duck > 0, (v) => { app.edit("duck", v ? 0.75 : 0); render(true); }), c.duck > 0 && num("مقدار الخفض", "duck", 0.2, 1, 0.05, pct, 0.75),
      h("div.two", {}, button("مؤثرات الصوت", "magic", () => { at.sound = "voice"; at.group.voice = undefined; open = ""; show("audio"); }), c.kind !== "audio" && button("افصل الصوت", "audio", () => { P.detach_audio(c.id); hide(); toast("صار الصوت في مسار لحاله"); }))]];
  };
  const colors = () => [
    num("السطوع", "bright", -0.5, 0.5, 0.01, sign(200), 0), num("التباين", "contrast", 0.4, 1.8, 0.02, pct, 1), num("التشبع", "sat", 0, 2, 0.02, pct, 1), num("حرارة اللون", "temp", -1, 1, 0.02, sign(100), 0), num("الحدة", "sharp", 0, 1, 0.02, pct, 0), num("تعتيم الأطراف", "vig", 0, 1, 0.02, pct, 0),
    button("رجّع الألوان", "undo", () => { app.edit("colors", (o) => { for (const k of ["bright", "contrast", "sat", "temp", "sharp", "vig"]) delete o[k]; }); render(true); }),
  ];
  const green = () => [on("شيل لون الخلفية", "key"), color("اللون اللي ينشال", c.key_color ?? "00c800", set("key_color")), num("قوة الإزالة", "key_tol", 0.02, 0.7, 0.01, pct, 0.25), note("صوّر قدام خلفية خضراء أو زرقاء، وتنشال ويطلع اللي تحتها.")];
  const letters = () => [c.auto && check("طبّق الشكل على كل الكابشن", P.all_caps, (v) => { P.all_caps = v; }), num("الحجم", "size", 24, 260, 1, int, 90), title("الخط"), fonts(c)];
  const paint = () => [
    color("لون الكتابة", c.color ?? "ffffff", set("color")), color("لون الحدود", c.stroke_color ?? "000000", set("stroke_color")), num("سماكة الحدود", "stroke", 0, 50, 1, int, 14), on("ظل", "shadow", true),
    on("خلفية", "box"), color("لون الخلفية", c.box_color ?? "000000cc", set("box_color")), (c.words || c.auto) && color("لون الكلمة المنطوقة", c.hot ?? "ffc61a", set("hot")),
  ];
  const caps = () => [chips(L.CAP_STYLES, c.cap ?? "none", (k) => { app.edit("cap", k); app.play(c.start, c.start + c.dur); })];
  const subs = f === "text" ? { الخط: letters, الألوان: paint, ...(c.words ? { "حركة الكابشن": caps } : {}), المكان: place, الحركة: motion }
    : f === "audio" ? { الصوت: sound } : { ...(P.info(c).type === "image" ? {} : { "السرعة والصوت": sound }), المكان: place, الحركة: motion, الألوان: colors, "خلفية خضراء": green };
  const keys = Object.keys(subs), cur = keys.includes(at.sub[f]) ? at.sub[f] : keys[0];
  return [f === "text" && button(c.text.replace(/\n/g, " ").slice(0, 40) || "اكتب", "text", () => { hide(); type(c); }, "wide"),
    keys.length > 1 && also(chips(Object.fromEntries(keys.map((k) => [k, k])), cur, (k) => { at.sub[f] = k; render(); }, "row"), "sub"), ...subs[cur]()];
}
const wait_font = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { wait_font.unobserve(e.target); e.target.go(); } }, { rootMargin: "120px" });
/** كل خط مكتوب بشكله، وينزل أول ما يبين */
function fonts(c) {
  const box = h("div.samples.fonts", { role: "radiogroup" });
  for (const [list, word] of [[L.FONTS_AR, ""], [L.FONTS_EN, ""]]) for (const f in list) {
    const v = h("canvas", { width: 330, height: 116 }), b = h("button", { type: "button", role: "radio", "aria-label": list[f][0], "aria-checked": String((c.font ?? "Lalezar") === f), onclick: () => { for (const x of box.children) x.setAttribute("aria-checked", String(x === b)); load_font(f).then(() => app.edit("font", f)); } }, v);
    b.go = () => load_font(f).then(() => sample(v, { text: list[f][0], font: f, size: 90, stroke: 0, shadow: false, color: "f5f2ea" }));
    box.append(b); wait_font.observe(b);
  }
  return box;
}

const PANELS = { media, audio, text: texts, ai: smart, fx: () => effects("fx"), filter: () => effects("filter"), trans, edit };
