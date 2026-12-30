// حالة البرنامج وأوامره. الواجهة تنادي من هنا.
import { P, family } from "./project.js";
import { Stage, fit_of } from "./stage.js";
import { Player } from "./player.js";
import { probe, prepare, type_of } from "./media.js";
import { SOUNDS } from "./fx.js";
import { toast } from "./ui.js";
import * as store from "./store.js";

const OURS = /^(sfx|demo)\//;  // ملفات تجي مع البرنامج نفسه، فما نحفظ نسخة منها

class App extends EventTarget {
  time = 0; fill = false; dirty = true; peek = null; player = new Player(); saved = true;

  emit(n) { this.dispatchEvent(new Event(n)); }
  on(n, f) { this.addEventListener(n, f); }
  setup(canvas) {
    this.stage = new Stage(canvas);
    this.stage.onrestore = () => { this.dirty = true; };
    const loop = () => { this.frame(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  frame() {
    if (this.busy || !P.file) return;
    const on = this.player.playing;
    if (on) {
      const t = this.player.time(), end = Math.min(this.until ?? Infinity, P.duration());
      this.time = Math.min(t, end);
      if (t >= end) this.stop();
      this.emit("time");
    }
    if (on || this.dirty || this.stage.waiting) { this.dirty = false; this.stage.draw(this.peek ?? Math.min(this.time, Math.max(0, P.duration() - 0.001)), on && !this.peek); }
  }
  redraw() { this.dirty = true; }
  seek(t) { this.stop(); this.time = Math.min(Math.max(t, 0), P.duration()); this.dirty = true; this.emit("time"); }
  /** يشغّل من لحظة، ويوقف عند until لو انحددت */
  play(from = this.time, until) {
    if (!P.clips.length) return;
    if (from >= P.duration() - 0.05) from = 0;
    this.until = until;
    this.time = from;
    this.player.play(from);
    this.emit("play");
  }
  stop() { if (this.player.playing) { this.time = Math.min(this.player.time(), P.duration()); this.player.stop(); this.dirty = true; this.emit("play"); this.emit("time"); } }
  toggle() { if (this.player.playing) this.stop(); else this.play(); }

  // ---------- الملفات ----------
  /** يضيف ملفات من الجوال ويحطها على التايم لاين ورا بعض. kind = audio ياخذ صوت الفيديو بس */
  async add_files(files, kind) {
    const list = [...files];
    if (!list.length) return [];
    const at = this.time, out = [];
    let bad = 0, end = Infinity;
    this.importing = true; this.emit("import");
    for (const f of list) {
      const path = `${f.name}|${f.size}|${f.lastModified ?? 0}`;
      let m = P.media[path];
      if (!m) {
        m = type_of(f) ? await probe(path, f).catch((e) => (console.warn(e), null)) : null;
        if (!m || (m.type !== "image" && !(m.dur > 0.02))) { bad++; continue; }
        P.media[path] = m;
        this.ready(m);
      }
      out.push(m);
      if (kind === "audio" && !m.audio) { toast("هذا الفيديو ما فيه صوت"); continue; }
      if (m.type === "audio" || kind === "audio") P.add_media(m, at, "audio");
      else { const c = P.add_media(m, end); end = c.start + c.dur; }
    }
    if (out.length > 1) P.select(-1);
    if (bad) toast(bad === list.length ? "ما قدرت أفتح الملف. جرب فيديو MP4 أو MOV." : `${bad} من الملفات ما انفتحت`);
    this.importing = false; this.emit("import");
    return out;
  }
  /** ملف ضاع من المتصفح: يختاره من جديد ويرجع لمكانه */
  async relink(path, f) {
    const m = type_of(f) ? await probe(path, f, P.media[path].name).catch(() => null) : null;
    if (!m) return toast("ما قدرت أفتح الملف");
    P.media[path] = m; this.dirty = true;
    this.ready(m);
  }
  /** صوت جاهز من المكتبة */
  async add_sound(k) { const m = await this.ours(`sfx/${k}.mp3`, SOUNDS[k]); if (m) P.add_media(m, this.time, "audio"); }
  /** ملف يجي مع البرنامج: صوت جاهز أو مقطع التجربة. blob إذا كان نازل من قبل */
  async ours(path, name, blob) {
    let m = P.media[path];
    if (!m) {
      m = await (blob ? Promise.resolve(blob) : fetch(path).then((r) => r.blob())).then((b) => probe(path, new File([b], path, { type: b.type }), name)).catch(() => null);
      if (!m) return blob ? undefined : toast("ما انفتح. يحتاج نت أول مرة، وبعدها يشتغل بدونه.");
      P.media[path] = m;
      this.ready(m);
    }
    return m;
  }
  /** تجهيز في الخلفية: صور المقطع وموجته، وحفظ نسخة منه داخل البرنامج */
  async ready(m) {
    m.busy = true;
    const tick = () => this.emit("media");
    await prepare(m, tick);
    m.busy = false;
    tick();
    if (OURS.test(m.path)) return;
    try { await store.put_file(m.path, m.file); }
    catch (e) { console.warn("حفظ", e); if (!this.warned) { this.warned = true; toast(e?.name === "QuotaExceededError" ? "مساحة الجوال ما تكفي لحفظ المقطع. صدّر الفيديو قبل ما تطلع." : "الحفظ مقفل هنا. صدّر الفيديو قبل ما تطلع."); } }
  }

  // ---------- المشاريع ----------
  create(size) {
    P.begin(String(Date.now()), "مشروع " + new Date().toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "long" }), size);
    this.enter();
  }
  enter() { this.time = 0; this.stage.clear(); this.dirty = true; this.emit("open"); }
  async open(id) {
    const j = structuredClone(await store.project(id)), media = {};
    for (const k in j.media) media[k] = { ...j.media[k], missing: true, busy: true };
    P.load(id, { ...j, media });
    this.enter();
    await Promise.all(Object.keys(media).map(async (k) => {
      let m = null;
      try {
        const f = OURS.test(k) ? await (await fetch(k)).blob() : await store.file(k);
        if (f) m = await probe(k, new File([f], j.media[k].name, { type: f.type }), j.media[k].name);
      } catch (e) { console.warn(k, e); }
      if (P.file !== id) return;
      if (m) { P.media[k] = m; this.ready(m); } else media[k].busy = false;
      this.dirty = true;
      this.emit("media");
    }));
  }
  async save() {
    if (!P.file || P.file === "practice") return;  // مقطع الدرس
    const media = {};
    for (const k of new Set(P.clips.map((c) => c.path).filter(Boolean))) { const { name, type, w, h, dur, fps } = P.media[k]; media[k] = { path: k, name, type, w, h, dur, fps }; }
    const s = JSON.parse(P.snapshot());
    try { await store.put_project({ id: P.file, at: Date.now(), dur: P.duration(), ...s, media, cover: this.cover }); this.saved = true; } catch (e) { console.warn("حفظ", e); }
  }
  /** صورة صغيرة للمشروع من اللقطة الحالية */
  snap() {
    if (!P.clips.length || !this.stage.gl) return;
    this.stage.draw(this.time);
    const c = this.stage.canvas, k = 320 / Math.max(c.width, c.height), o = document.createElement("canvas");
    o.width = c.width * k; o.height = c.height * k;
    o.getContext("2d").drawImage(c, 0, 0, o.width, o.height);
    this.cover = o.toDataURL("image/jpeg", 0.75);
  }

  // ---------- المقطع اللي نشتغل عليه ----------
  /** المحدد، أو اللي تحت المؤشر. sound: لازم يكون فيه صوت */
  target(sound = false) {
    const fits = (c) => c && (sound ? P.has_audio(c) && c.vol > 0 : family(c) === "video"), s = P.selected();
    if (fits(s)) return s;
    return [...P.of("main"), ...(sound ? P.of("audio") : [])].find((c) => fits(c) && this.time >= c.start - 0.001 && this.time < c.start + c.dur) ?? (sound ? null : P.of("main").at(-1)) ?? null;
  }
  targets(sound = false) {
    const c = this.target(sound);
    if (!c) return [];
    return this.fill ? P.clips.filter((o) => o.kind === c.kind) : P.picked.includes(c.id) ? P.mates(c) : [c];
  }
  step(tag) {
    const now = performance.now();
    if (tag !== this._tag || now - this._last > 700) P.mark();
    this._tag = tag; this._last = now;
  }
  /** تعديل بخطوة تراجع وحدة لكل سحبة */
  edit(key, val, cs = P.mates()) {
    if (!cs.length) return;
    this.step(key + cs[0].id);
    if (key === "speed") { P.set_speed(cs, val); return P.touch(); }
    for (const c of cs) typeof val === "function" ? val(c) : (c[key] = val);
    P.emit("changed");
  }
  split() { if (!P.split_at(this.time)) toast("حط الخط الأبيض على نص المقطع أول"); }
  remove() { if (P.picked.length) P.delete([...P.picked]); else toast("اضغط على مقطع أول"); }
  copy() { if (P.picked.length) P.duplicate_clips([...P.picked]); else toast("اضغط على مقطع أول"); }
  /** يوقف الصورة: يحفظ اللقطة الظاهرة كصورة ويحطها بين الجزئين */
  async freeze() {
    const s = P.selected(), here = (c) => c && this.time >= c.start - 0.001 && this.time < c.start + c.dur, c = s && family(s) === "video" && here(s) ? s : P.of("main").find(here), m = P.info(c);
    if (!c || !m.file) return toast("حط الخط الأبيض على فيديو أول");
    this.stop();
    const src = this.stage._src_time(c, this.time - c.start), img = m.type === "image" ? m.img : await this.stage.grab(c, src);
    if (!img) return toast("ما قدرت آخذ اللقطة. جرب مرة ثانية.");
    const b = await new Promise((r) => img.toBlob(r, "image/jpeg", 0.95)), path = `لقطة|${m.path}|${src.toFixed(3)}`, f = await probe(path, new File([b], "لقطة.jpg", { type: "image/jpeg" }));
    P.media[path] = f;
    this.ready(f);
    P.freeze(c, this.time, f);
    toast("انضافت صورة ثابتة ثانيتين. اسحب طرفها وتطول.");
  }
  fill_screen(cs) { this.edit("fill", (c) => { const f = fit_of(c); c.scale = Math.max(P.size.x / f.x, P.size.y / f.y); }, cs); }
}
export const app = new App();
