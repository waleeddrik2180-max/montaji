// بيانات المشروع وكل عمليات القص. نفس مفاتيح نسخة الكمبيوتر ونفس سلوكها (project.gd)، فلا تغيّر أسماءها.
// kind: main (المسار الرئيسي، متلاصق دائماً) | overlay | text | audio
import { LOOK } from "./lists.js";

export const MIN_DUR = 0.1;
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const byStart = (a, b) => a.start - b.start;

class Project extends EventTarget {
  file = ""; title = "مشروع جديد"; size = { x: 1080, y: 1920 }; fps = 30;
  clips = []; media = {}; sel = -1; picked = []; all_caps = true; look = {};
  _next = 1; _undo = []; _redo = [];

  emit(name) { this.dispatchEvent(new Event(name)); }
  on(name, fn) { this.addEventListener(name, fn); }

  // ---------- قراءة ----------
  get_clip(id) { return this.clips.find((c) => c.id === id); }
  selected() { return this.get_clip(this.sel); }
  picks() { return this.clips.filter((c) => this.picked.includes(c.id)); }
  static family(c) { return c.kind === "main" || c.kind === "overlay" ? "video" : c.kind; }
  /** المقاطع اللي ينطبق عليها التعديل: المحدد اللي من نفس النوع، ومعه باقي الكابشن */
  mates(c = this.selected()) {
    if (!c) return [];
    const out = this.picks().filter((o) => Project.family(o) === Project.family(c));
    if (c.auto && this.all_caps) out.push(...this.clips.filter((o) => o.auto && (o.lang ?? "") === (c.lang ?? "") && !out.includes(o)));
    return out.length ? out : [c];
  }
  of(kind) { return this.clips.filter((c) => c.kind === kind).sort(byStart); }
  duration() { return this.clips.reduce((d, c) => Math.max(d, c.start + c.dur), 0); }
  info(c) { return this.media[c?.path] ?? {}; }
  lanes(kind) { return this.clips.reduce((n, c) => (c.kind === kind ? Math.max(n, c.lane + 1) : n), 0); }
  has_audio(c) { return !!c && c.kind !== "text" && !!this.info(c).audio; }

  // ---------- الحفظ والتراجع ----------
  snapshot() { return JSON.stringify({ clips: this.clips, size: [this.size.x, this.size.y], fps: this.fps, next: this._next, title: this.title }); }
  _restore(s) {
    const j = JSON.parse(s);
    this.clips = j.clips;
    this.size = { x: j.size[0], y: j.size[1] };
    this.fps = j.fps; this.title = j.title; this._next = j.next;
    this._prune();
  }
  /** نادِها قبل أي تعديل */
  mark() {
    this._undo.push(this.snapshot());
    if (this._undo.length > 100) this._undo.shift();
    this._redo = [];
  }
  _swap(from, to) {
    if (!from.length) return;
    to.push(this.snapshot());
    this._restore(from.pop());
    this.touch();
    this.emit("selection");
  }
  undo() { this._swap(this._undo, this._redo); }
  redo() { this._swap(this._redo, this._undo); }
  touch() { this._pack(); this.emit("changed"); }

  begin(file, title, size) {
    Object.assign(this, { file, title, size, fps: 30, clips: [], media: {}, _next: 1 });
    this._fresh();
  }
  load(file, j) {
    this.file = file;
    this.media = j.media;
    this._restore(JSON.stringify(j));
    this._fresh();
  }
  _fresh() {
    this.picked = []; this.sel = -1; this._undo = []; this._redo = [];
    this.touch();
    this.emit("selection");
  }

  select(id) { this.pick(id >= 0 ? [id] : []); }
  pick(ids) {
    if (ids.join() === this.picked.join()) return;
    this.picked = ids;
    this.sel = ids.at(-1) ?? -1;
    this.emit("selection");
  }
  _prune() {
    this.picked = this.picked.filter((i) => this.get_clip(i));
    this.sel = this.picked.at(-1) ?? -1;
  }

  // ---------- إضافة ----------
  make(kind, start, dur, props = {}) {
    return { id: this._next++, kind, lane: 0, start, dur, x: 0, y: 0, scale: 1, rot: 0, opacity: 1, ...props };
  }
  add_media(m, at, kind = m.type === "audio" ? "audio" : "main") {
    this.mark();
    const c = this.make(kind, at, m.type === "image" ? 4 : m.dur, { path: m.path, in: 0, speed: 1, vol: 1 });
    if (kind === "overlay") c.scale = 0.5;
    if (kind === "main") {
      if (!this.clips.length && m.type === "video") this.fps = m.fps > 50 ? 60 : 30;
      this._anchored(() => {
        c.start = this._insert_time(at);
        this.clips.push(c);
        this._pack();
      });
    } else {
      this.place(c);
      this.clips.push(c);
    }
    this.touch();
    this.select(c.id);
    return c;
  }
  add_text(at, props, dur = 3) {
    this.mark();
    const c = this.make("text", at, dur, props);
    this.place(c);
    this.clips.push(c);
    this.touch();
    this.select(c.id);
    return c;
  }
  /** أول مسار فاضي للمقطع */
  place(c) {
    while (this.clips.some((o) => o.id !== c.id && o.kind === c.kind && o.lane === c.lane && o.start < c.start + c.dur - 0.001 && c.start < o.start + o.dur - 0.001)) c.lane++;
  }
  /** أقرب حد قص على المسار الرئيسي، بناقص شعرة حتى يدخل قبل المقطع اللي بعده */
  _insert_time(t) {
    for (const c of this.of("main")) if (t < c.start + c.dur * 0.5) return c.start - 0.0001;
    return Infinity;
  }
  /** المسار الرئيسي متلاصق: كل مقطع يبدأ من نهاية اللي قبله */
  _pack() {
    let t = 0;
    for (const c of this.of("main")) { c.start = t; t += c.dur; }
    for (const kind of ["overlay", "text", "audio"]) {  // حذف المسارات الفاضية
      const mine = this.clips.filter((c) => c.kind === kind), keys = [...new Set(mine.map((c) => c.lane))].sort((a, b) => a - b);
      for (const c of mine) c.lane = keys.indexOf(c.lane);
    }
  }

  // ---------- الربط: النصوص والأصوات تتبع اللقطة اللي تحتها ----------
  _anchor(t, ms) {
    for (const c of ms) if (t >= c.start - 0.0005 && t < c.start + c.dur - 0.0005) return [c.id, c.path, c.in + (t - c.start) * c.speed, t];
    return [-1, "", 0, t];
  }
  _resolve(a, old_end, ms) {
    if (a[0] === -1) {  // بعد نهاية الفيديو: يتحرك مع النهاية
      const end = ms.length ? ms.at(-1).start + ms.at(-1).dur : 0;
      return old_end > 0 && ms.length ? Math.max(0, a[3] + end - old_end) : a[3];
    }
    let best = -1, score = Infinity;
    for (const c of ms) {
      if (c.path !== a[1]) continue;
      const s0 = c.in, s1 = c.in + c.dur * c.speed, inside = a[2] >= s0 - 0.0005 && a[2] < s1 - 0.0005;
      if (!inside && s0 < a[2]) continue;
      const t = c.start + Math.max(0, a[2] - s0) / c.speed;
      // نفس المقطع أولاً، ثم اللي يحتوي اللحظة، ثم أقرب جزء باقٍ بعدها
      const sc = (inside ? 0 : 1e6 + (s0 - a[2]) * 100) + (c.id === a[0] ? 0 : 1000) + Math.abs(t - a[3]);
      if (sc < score) { score = sc; best = t; }
    }
    return best;
  }
  _anchored(edit) {
    let ms = this.of("main");
    const old_end = ms.length ? ms.at(-1).start + ms.at(-1).dur : 0;
    const hold = this.clips.filter((c) => c.kind !== "main").map((c) => [c, this._anchor(c.start, ms), this._anchor(c.start + c.dur - 0.002, ms),
      (c.words ?? []).map((w) => [this._anchor(c.start + w.t, ms), this._anchor(c.start + w.t + w.d - 0.002, ms)])]);
    edit();
    ms = this.of("main");
    const drop = (c) => { this.clips = this.clips.filter((o) => o !== c); };
    for (const [c, a, b, words] of hold) {
      let s = this._resolve(a, old_end, ms);
      if (s < 0) s = this._resolve([-1, "", 0, a[3]], old_end, ms);
      if (c.kind === "text") {
        let e = this._resolve(b, old_end, ms);
        if (e < 0) e = s + c.dur;
        if (e - s < 0.06) { drop(c); continue; }
        c.dur = e + 0.002 - s;
        const keep = [];
        words.forEach(([wa, wb], i) => {
          const ws = this._resolve(wa, old_end, ms), we = this._resolve(wb, old_end, ms) + 0.002;
          if (we - ws > 0.03) keep.push(Object.assign(c.words[i], { t: ws - s, d: we - ws }));
        });
        if (c.words?.length) {
          c.words = keep;
          c.text = keep.map((w) => w.w).join(" ");
          if (!keep.length) { drop(c); continue; }
        }
      }
      c.start = Math.max(0, s);
    }
    for (const [c] of hold) if (this.clips.includes(c)) this.place(c);
  }

  // ---------- القص ----------
  split_at(t) {
    const under = (c) => t > c.start + MIN_DUR && t < c.start + c.dur - MIN_DUR;
    let targets = this.picks().filter(under);
    if (!targets.length) targets = this.of("main").filter(under);
    if (!targets.length) return false;
    this.mark();
    for (const c of targets) this._split(c, t - c.start);
    this.touch();
    return true;
  }
  _split(c, at) {
    const r = structuredClone(c);
    r.id = this._next++;
    r.start = c.start + at;
    r.dur = c.dur - at;
    c.dur = at;
    if ("in" in r) r.in = c.in + at * c.speed;
    delete r.trans; delete r.fade_in; delete c.fade_out;
    r.anim_in = ""; c.anim_out = "";
    if (c.words?.length) {
      const all = c.words;
      c.words = all.filter((w) => w.t < at);
      r.words = all.filter((w) => w.t >= at).map((w) => ({ t: w.t - at, d: w.d, w: w.w }));
      for (const x of [c, r]) x.text = x.words.map((w) => w.w).join(" ");
    }
    this.clips.push(r);
    return r;
  }
  delete(ids) {
    const gone = this.clips.filter((c) => ids.includes(c.id));
    if (!gone.length) return;
    this.mark();
    this.clips = this.clips.filter((c) => !ids.includes(c.id) || c.kind === "main");
    if (gone.some((c) => c.kind === "main")) this._anchored(() => {
      this.clips = this.clips.filter((c) => !ids.includes(c.id));
      this._pack();
    });
    this.touch();
    this.select(-1);
  }
  /** النسخ تطلع ورا المحدد على طول وبنفس ترتيبه */
  duplicate_clips(ids) {
    const from = this.clips.filter((c) => ids.includes(c.id)).sort(byStart);
    if (!from.length) return;
    this.mark();
    const shift = Math.max(...from.map((c) => c.start + c.dur - from[0].start));
    const made = from.map((c) => ({ ...structuredClone(c), id: this._next++, start: c.start + shift }));
    const mains = made.filter((c) => c.kind === "main");
    if (mains.length) this._anchored(() => {
      this.clips.push(...mains);
      this._line_up(mains, from.filter((c) => c.kind === "main").at(-1));
    });
    made.forEach((n, i) => {
      if (n.kind === "main") return;
      from.forEach((f, k) => {  // نسخة النص تطلع فوق نسخة لقطته
        if (f.kind === "main" && from[i].start >= f.start && from[i].start < f.start + f.dur) n.start = made[k].start + from[i].start - f.start;
      });
      this.place(n);
      this.clips.push(n);
    });
    this.touch();
    this.pick(made.map((c) => c.id));
  }
  /** يحط مقاطع رئيسية ورا بعض بعد مقطع معين */
  _line_up(cs, after) {
    const at = after.start + after.dur - 0.0001;
    cs.forEach((c, i) => { c.start = at + (0.00009 * i) / cs.length; });
    this._pack();
  }
  /** تغيير بداية أو نهاية المقطع. d هي الحركة بالثواني. */
  trim(c, left, d) {
    const m = this.info(c), limited = m.type === "video" || m.type === "audio";
    if (left) {
      d = Math.min(d, c.dur - MIN_DUR);
      if (limited) d = Math.max(d, -c.in / c.speed);
      if (c.kind !== "main") { d = Math.max(d, -c.start); c.start += d; }
      if ("in" in c) c.in = limited ? Math.max(0, c.in + d * c.speed) : 0;
      c.dur -= d;
      for (const w of c.words ?? []) w.t -= d;
    } else {
      d = Math.max(d, MIN_DUR - c.dur);
      if (limited) d = Math.min(d, (m.dur - c.in) / c.speed - c.dur);
      c.dur += d;
    }
    if (c.words?.length) c.words = c.words.filter((w) => w.t + w.d > 0.02 && w.t < c.dur);
  }
  trim_anchored(c, left, d) {
    if (c.kind === "main") this._anchored(() => { this.trim(c, left, d); this._pack(); });
    else this.trim(c, left, d);
  }
  set_speed(cs, v) {
    this._anchored(() => {
      for (const c of cs) { c.dur = (c.dur * c.speed) / v; c.speed = v; }
      this._pack();
    });
    for (const c of cs) if (c.kind !== "main") this.place(c);
  }
  move_main(cs, t) {
    cs.sort(byStart);
    this._anchored(() => {
      for (const c of cs) c.start = Infinity;
      const at = Math.min(this._insert_time(t), 1e7);
      cs.forEach((c, i) => { c.start = at + (0.00009 * i) / cs.length; });
      this._pack();
    });
  }
  /** يوقف الصورة عند لحظة: يقص المقطع هناك ويحط بين الجزئين صورة ثابتة بنفس شكله */
  freeze(c, t, m, dur = 2) {
    this.mark();
    const f = structuredClone(c);
    for (const k of ["trans", "fade_in", "fade_out", "voice", "duck", "anim_in", "anim_out", "loop"]) delete f[k];
    Object.assign(f, { id: this._next++, path: m.path, in: 0, speed: 1, vol: 0, dur });
    const at = t - c.start;
    const edit = () => {
      let after = c;
      if (at > MIN_DUR && at < c.dur - MIN_DUR) { after = this._split(c, at); f.start = after.start; }
      else if (at <= MIN_DUR) f.start = c.start;
      else { f.start = c.start + c.dur; after = null; }
      if (c.kind === "main") f.start -= 0.0001;
      else if (after) after.start += dur;
      this.clips.push(f);
      this._pack();
      if (c.kind !== "main") { this.place(f); if (after) this.place(after); }
    };
    if (c.kind === "main") this._anchored(edit); else edit();
    this.touch();
    this.select(f.id);
  }
  detach_audio(id) {
    const c = this.get_clip(id);
    if (!this.has_audio(c) || c.kind === "audio") return;
    this.mark();
    const a = this.make("audio", c.start, c.dur, { path: c.path, in: c.in, speed: c.speed, vol: c.vol });
    this.place(a);
    this.clips.push(a);
    c.vol = 0;
    this.touch();
  }
  /** حذف أجزاء من مصدر المقاطع: cuts = {id: [[من, إلى], ...]} بزمن الملف الأصلي. يستخدمه حذف الصمت. */
  cut_ranges(cuts) {
    const before = this.duration();
    this.mark();
    this._anchored(() => {
      for (const id in cuts) {
        const c = this.get_clip(+id), parts = [], end = c.in + c.dur * c.speed;
        let a = c.in;
        for (const [r0, r1] of [...cuts[id]].sort((x, y) => x[0] - y[0])) {
          if (r1 <= a || r0 >= end) continue;
          if (r0 - a > MIN_DUR * c.speed) parts.push([a, r0]);
          a = Math.max(a, r1);
        }
        if (end - a > MIN_DUR * c.speed) parts.push([a, end]);
        if (!parts.length) { this.clips = this.clips.filter((o) => o !== c); continue; }
        const base = structuredClone(c);
        parts.forEach(([p0, p1], i) => {
          const n = i ? { ...structuredClone(base), id: this._next++, anim_in: "" } : c;
          if (i) { delete n.trans; delete n.fade_in; this.clips.push(n); }
          if (i < parts.length - 1) { delete n.fade_out; n.anim_out = ""; }
          n.in = p0;
          n.dur = (p1 - p0) / c.speed;
          n.start = base.start + i * 0.00001;
        });
      }
      this._pack();
    });
    this._prune();
    this.touch();
    this.emit("selection");
    return before - this.duration();
  }

  // ---------- نسخ الشكل ----------
  static look_parts(fam) { return { video: ["الألوان", "المؤثر والحركة", "المكان والحجم"], text: ["الخط", "المؤثر والحركة", "المكان والحجم"], audio: ["الصوت"] }[fam]; }
  copy_look() {
    const c = this.selected();
    if (c) this.look = { family: Project.family(c), from: structuredClone(c) };
    return !!c;
  }
  /** يلصق الشكل على كل المحدد من نفس النوع. المدة والصوت والترتيب ما تتغير. يرجع كم مقطع تغيّر */
  paste_look(parts) {
    const fits = this.picks().filter((c) => Project.family(c) === this.look.family);
    if (!fits.length) return 0;
    const to = this.mates(fits.at(-1));
    this.mark();
    for (const c of to) for (const k of parts.flatMap((p) => LOOK[p])) {
      if (k === "cap" && !(c.words && this.look.from.words)) continue;
      if (k in this.look.from) c[k] = structuredClone(this.look.from[k]); else delete c[k];
    }
    this.touch();
    this.emit("selection");
    return to.length;
  }
}
export const family = Project.family, look_parts = Project.look_parts;
export const P = new Project();
