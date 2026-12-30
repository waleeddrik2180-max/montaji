// التايم لاين: المؤشر ثابت بالنص والمقاطع تتحرك تحته. سحب، تقريب بإصبعين، تقصير، وضغطة مطولة للنقل.
import { P } from "./project.js";
import { EFFECTS } from "./fx.js";
import { is_ar } from "./text.js";
import { STRIP } from "./media.js";

const RULER = 30, H = { text: 34, overlay: 46, main: 72, audio: 44 };
const COL = { text: "#c9622c", auto: "#a8821a", overlay: "#6a5a9e", main: "#3a3733", audio: "#20705f" }, ACC = "#ffc61a";
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
export const fmt = (t, dec) => `${Math.floor(t / 60)}:${String(Math.floor(t) % 60).padStart(2, "0")}` + (dec ? "." + Math.floor((t % 1) * 10 + 0.01) : "");

export class Timeline {
  zoom = 60; time = 0; sy = 0; mode = ""; drop = -1; snap = -1; lift = null; w = 0; h = 0; touches = new Map(); v = 0;
  /** on: {seek(t), stop(), trans(id), peek(t|null), moved()} */
  constructor(canvas, on) {
    this.c = canvas; this.g = canvas.getContext("2d"); this.on = on;
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener("pointerdown", (e) => this._down(e));
    canvas.addEventListener("pointermove", (e) => this._move(e));
    canvas.addEventListener("pointerup", (e) => this._up(e));
    canvas.addEventListener("pointercancel", (e) => this._up(e, true));
    canvas.addEventListener("wheel", (e) => { e.preventDefault(); if (e.ctrlKey) this.set_zoom(this.zoom * (e.deltaY < 0 ? 1.15 : 0.87)); else this._seek(this.time + ((e.deltaX || e.deltaY) * 0.8) / this.zoom); }, { passive: false });
  }
  resize() {
    const r = this.c.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 3);
    if (!r.width) return;
    this.w = r.width; this.h = r.height; this.k = k;
    this.c.width = Math.round(r.width * k); this.c.height = Math.round(r.height * k);
    this.draw();
  }
  x_of(t) { return this.w / 2 + (t - this.time) * this.zoom; }
  t_of(x) { return this.time + (x - this.w / 2) / this.zoom; }
  rows() {
    const out = []; let y = RULER + 6 - this.sy;
    for (const k of ["text", "overlay"]) for (let l = P.lanes(k) - 1; l >= 0; l--) { out.push([k, l, y]); y += H[k] + 4; }
    out.push(["main", 0, y]); y += H.main + 4;
    for (let l = 0; l < P.lanes("audio"); l++) { out.push(["audio", l, y]); y += H.audio + 4; }
    this.bottom = y + this.sy + 6;
    return out;
  }
  rect_of(c, rows = this.rows()) { const r = rows.find((r) => r[0] === c.kind && r[1] === c.lane); return r && { x: this.x_of(c.start), y: r[2], w: Math.max(c.dur * this.zoom, 3), h: H[c.kind] }; }
  set_zoom(z) { this.zoom = clamp(z, 2, 400); this.draw(); }
  fit() { this.zoom = clamp((this.w * 0.8) / Math.max(P.duration(), 1), 8, 90); this.draw(); }
  /** يخلي صف المقطع المحدد ظاهر */
  reveal(c) {
    if (c && c.dur * this.zoom < 44) this.zoom = clamp(70 / c.dur, this.zoom, 90);  // أضيق من إن الإصبع يمسك طرفه
    const r = c && this.rect_of(c);
    if (r) { if (r.y < RULER + 4) this.sy -= RULER + 6 - r.y; else if (r.y + r.h > this.h - 4) this.sy += r.y + r.h - this.h + 8; this._limit(); }
  }
  _limit() { this.rows(); this.sy = clamp(this.sy, 0, Math.max(0, this.bottom - this.h)); }
  _seek(t) { this.on.seek(clamp(t, 0, P.duration())); }

  // ---------- الرسم ----------
  draw() { if (!this.queued) { this.queued = true; requestAnimationFrame(() => { this.queued = false; if (this.w) this._draw(); }); } }
  _draw() {
    const g = this.g, { w, h } = this;
    this._limit();
    const rows = this.rows();
    g.setTransform(this.k, 0, 0, this.k, 0, 0);
    g.fillStyle = "#141311"; g.fillRect(0, 0, w, h);
    const main = rows.find((r) => r[0] === "main");
    g.fillStyle = "#1d1b19"; g.fillRect(0, main[2], w, H.main);
    this.main_y = main[2];
    for (const kind of ["audio", "main", "overlay", "text"]) for (const c of P.of(kind)) { const r = this.rect_of(c, rows); if (r && r.x + r.w > 0 && r.x < w && c !== this.lift) this._clip(c, r); }
    const ms = P.of("main");
    for (let i = 1; i < ms.length; i++) {
      const c = ms[i], x = this.x_of(c.start), y = main[2] + H.main / 2, on = !!c.trans;
      if ((c.dur * this.zoom < 26 && ms[i - 1].dur * this.zoom < 26 && !on) || x < -20 || x > w + 20) continue;
      this._box(x - 11, y - 11, 22, 22, 7, on ? ACC : "#f4f1ea");
      g.fillStyle = "#1a1712"; g.beginPath();
      g.moveTo(x - 6, y - 5); g.lineTo(x, y); g.lineTo(x - 6, y + 5); g.moveTo(x + 6, y - 5); g.lineTo(x, y); g.lineTo(x + 6, y + 5); g.fill();
    }
    if (this.lift) {  // المقطع المرفوع تحت الإصبع
      const c = this.lift, r = this.rect_of(c, rows);
      g.save(); g.globalAlpha = 0.85; g.shadowColor = "#000"; g.shadowBlur = 18;
      if (c.kind === "main") { const s = Math.min(r.w, 110); this._clip(c, { x: this.finger.x - s / 2, y: r.y - 8, w: s, h: r.h }); } else this._clip(c, r);
      g.restore();
    }
    // المسطرة
    g.fillStyle = "#1a1816"; g.fillRect(0, 0, w, RULER);
    const step = [0.1, 0.5, 1, 2, 5, 10, 30, 60, 120, 300].find((s) => s * this.zoom >= 64) ?? 300;
    g.font = "12px system-ui, sans-serif"; g.textAlign = "left"; g.direction = "ltr"; g.textBaseline = "alphabetic";
    for (let i = Math.max(0, Math.floor(this.t_of(0) / step)); this.x_of(i * step) < w; i++) {
      const x = this.x_of(i * step);
      g.fillStyle = "#5b564e"; g.fillRect(x, 21, 1, RULER - 21);
      g.fillStyle = "#a39d92"; g.fillText(fmt(i * step, step < 1), x + 4, 19);
    }
    if (this.drop >= 0) { g.fillStyle = ACC; g.fillRect(this.x_of(this.drop) - 2, main[2] - 6, 4, H.main + 12); }
    if (this.snap >= 0) { g.fillStyle = "rgba(255,198,26,.7)"; g.fillRect(this.x_of(this.snap), RULER, 1, h); }
    const x = w / 2;
    g.fillStyle = "#fff"; g.fillRect(x - 1, 8, 2, h);
    g.beginPath(); g.moveTo(x - 7, 4); g.lineTo(x + 7, 4); g.lineTo(x + 7, 14); g.lineTo(x, 22); g.lineTo(x - 7, 14); g.fill();
    this.on.moved?.();
  }
  _box(x, y, w, h, r, fill) { const g = this.g; g.beginPath(); g.roundRect(x, y, w, h, r); if (fill) { g.fillStyle = fill; g.fill(); } }
  _clip(c, r) {
    const g = this.g, m = P.info(c), x0 = Math.max(r.x, 0), x1 = Math.min(r.x + r.w, this.w), on = P.picked.includes(c.id);
    const b = { x: r.x + 0.5, y: r.y, w: Math.max(r.w - 1, 2), h: r.h };
    g.save();
    this._box(b.x, b.y, b.w, b.h, 6, c.auto ? COL.auto : COL[c.kind]);
    g.clip();
    if (m.missing) { g.fillStyle = "#7a1f14"; g.fillRect(x0, b.y, x1 - x0, b.h); this._label("الملف مفقود", x0, x1, b.y, b.h, "#fff"); }
    else if (c.kind === "main" || c.kind === "overlay") {
      const wave = c.kind === "main" && P.has_audio(c) ? 20 : 0, th = b.h - wave;
      if (m.strip) {
        const sw = m.strip_w, w = (th / STRIP) * sw;
        for (let k = Math.max(0, Math.floor((x0 - b.x) / w)); b.x + k * w < x1; k++) {
          const src = c.in + ((k * w + Math.min(k * w + w, b.w)) / 2 / this.zoom) * c.speed, i = clamp(Math.floor((src / Math.max(m.dur, 0.1)) * m.strip_n), 0, m.strip_n - 1);
          g.drawImage(m.strip, i * sw, 0, sw, STRIP, b.x + k * w, b.y, w + 0.5, th);
        }
      }
      if (wave) { g.fillStyle = "#123f36"; g.fillRect(x0, b.y + th, x1 - x0, wave); this._wave(c, m, b, b.y + th, wave, x0, x1, "#7fd8c1"); }
    } else if (c.kind === "audio") { this._wave(c, m, b, b.y + 15, b.h - 17, x0, x1, "#9be8d3"); this._label(m.name ?? "", x0, x1, b.y, 17, "#fff", 12); }
    else this._label(c.text.replace(/\n/g, " "), x0, x1, b.y, b.h, "#fff");
    if (m.busy) this._label("يتجهز...", x0, x1, b.y, b.h, ACC);
    const tags = (c.speed && Math.abs(c.speed - 1) > 0.01 ? +c.speed.toFixed(2) + "× " : "") + (c.fx ? EFFECTS[c.fx] : "");
    if (tags && x1 - x0 > 60) {
      g.font = "11px system-ui, sans-serif"; g.direction = "rtl"; g.textAlign = "left";
      const w = g.measureText(tags).width + 12, tx = x0 + (on ? 16 : 6);
      this._box(tx, b.y + 4, w, 18, 5, "rgba(0,0,0,.72)"); g.fillStyle = ACC; g.fillText(tags, tx + 6, b.y + 17);
    }
    g.restore();
    if (on) {
      g.strokeStyle = ACC; g.lineWidth = 2; this._box(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 6); g.stroke();
      if (c !== this.lift) for (const x of [b.x - 5, b.x + b.w - 9]) { this._box(x, b.y, 14, b.h, 5, ACC); g.fillStyle = "#1a1712"; g.fillRect(x + 6, b.y + b.h * 0.34, 2, b.h * 0.32); }
    }
  }
  _label(s, x0, x1, y, h, col, px = 13) {
    const g = this.g, room = x1 - x0 - 18;
    if (room < 12) return;
    g.font = `${px}px system-ui, sans-serif`; g.textBaseline = "middle";
    const ar = is_ar(s), w = g.measureText(s).width;
    if (w > room) s = [...s].slice(0, Math.floor(([...s].length * room) / w)).join("").trim();  // القص من آخر الكلام، مو من أوله
    g.fillStyle = col; g.direction = ar ? "rtl" : "ltr"; g.textAlign = ar ? "right" : "left";
    g.fillText(s, ar ? x1 - 9 : x0 + 9, y + h / 2 + 1);
    g.textBaseline = "alphabetic";
  }
  _wave(c, m, b, y, h, x0, x1, col) {
    if (!m.peak) return;
    const g = this.g, mid = y + h / 2, per = (2 / this.zoom) * c.speed / 0.02;
    g.globalAlpha = clamp(0.35 + c.vol * 0.6, 0.2, 1) * (this.lift === c ? 0.85 : 1);
    g.fillStyle = col; g.beginPath();
    for (let x = b.x + Math.ceil((x0 - b.x) / 2) * 2; x < x1; x += 2) {
      const i = Math.floor((c.in + ((x - b.x) / this.zoom) * c.speed) / 0.02);
      let p = 0;
      for (let k = i, n = Math.max(i + 1, Math.min(i + per, i + 60)); k < n; k++) if (m.peak[k] > p) p = m.peak[k];
      const a = Math.max(0.5, Math.min(1, (p / 255) * Math.max(0.3, Math.min(c.vol, 1.6)) * 1.25) * (h / 2 - 1));
      g.rect(x, mid - a, 1.4, a * 2);
    }
    g.fill(); g.globalAlpha = 1;
  }

  // ---------- اللمس ----------
  _at(e) { const r = this.c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  _hit(p) {
    const rows = this.rows(), s = P.selected();
    if (s) {
      const r = this.rect_of(s, rows);
      if (r && p.y >= r.y - 4 && p.y <= r.y + r.h + 4) {
        const a = p.x - r.x, b = p.x - (r.x + r.w), inner = Math.min(16, r.w / 3);  // المقبض يمتد برا المقطع عشان الإصبع
        if (a > -26 && a < inner) return [s, "left"];
        if (b < 26 && b > -inner) return [s, "right"];
      }
    }
    for (const c of P.clips) { const r = this.rect_of(c, rows); if (r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) return [c, "clip"]; }
    return [null, ""];
  }
  _down(e) {
    this.c.setPointerCapture(e.pointerId);
    const p = this._at(e);
    this.touches.set(e.pointerId, p);
    this.v = 0;
    this.on.stop();
    if (this.touches.size === 2) {
      this._cancel();
      const [a, b] = [...this.touches.values()];
      this.mode = "pinch"; this.pinch = { d: Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)), z: this.zoom };
      return;
    }
    if (this.touches.size > 2) return;
    const [c, what] = this._hit(p);
    this.from = p; this.finger = p; this.t0 = this.t_of(p.x); this.hit = c; this.moved = false; this.trail = [[performance.now(), p.x]];
    const ms = P.of("main");
    this.node = p.y > RULER && what !== "left" && what !== "right" ? ms.slice(1).find((m) => Math.abs(this.x_of(m.start) - p.x) < 18 && Math.abs(this.main_y + H.main / 2 - p.y) < 20)?.id : undefined;
    this.mode = what === "left" || what === "right" ? what : "press";
    if (c && this.mode === "press") this.hold = setTimeout(() => this._lift(c), 380);
  }
  _lift(c) {
    this.mode = "move"; this.lift = c; this.moved = false;
    this.orig = structuredClone(c);
    if (!P.picked.includes(c.id)) P.select(c.id);
    navigator.vibrate?.(12);
    this._auto();
    this.draw();
  }
  _start_edit() { if (!this.moved) { this.moved = true; P.mark(); this.orig = structuredClone(this.hit); } }
  _move(e) {
    if (!this.touches.has(e.pointerId)) return;
    const p = this._at(e);
    this.touches.set(e.pointerId, p);
    if (this.mode === "pinch") {
      if (this.touches.size < 2) return;
      const [a, b] = [...this.touches.values()];
      this.set_zoom((this.pinch.z * Math.max(24, Math.hypot(a.x - b.x, a.y - b.y))) / this.pinch.d);
      return;
    }
    this.finger = p;
    const dx = p.x - this.from.x, dy = p.y - this.from.y;
    if (this.mode === "press") {
      if (Math.hypot(dx, dy) < 7) return;
      clearTimeout(this.hold);
      this.mode = Math.abs(dy) > Math.abs(dx) * 1.2 && this.bottom > this.h ? "rows" : "scrub";
      this.from = p; this.start = { time: this.time, sy: this.sy };
      return;
    }
    if (this.mode === "scrub") {
      this.trail.push([performance.now(), p.x]);
      while (this.trail.length > 2 && this.trail.at(-1)[0] - this.trail[0][0] > 90) this.trail.shift();
      this._seek(this.start.time - (p.x - this.from.x) / this.zoom);
    } else if (this.mode === "rows") { this.sy = this.start.sy - (p.y - this.from.y); this.draw(); }
    else if (this.mode === "left" || this.mode === "right") { if (!this.moved && Math.abs(dx) < 3) return; this._start_edit(); this._auto(); this._drag(); }
    else if (this.mode === "move") { if (!this.moved && Math.hypot(dx, dy) < 4) return; this._start_edit(); this._drag(); }
  }
  /** يحرك المقطع لمكان الإصبع. يُحسب بالوقت مو بالبكسل، فيشتغل حتى والشاشة تمشي */
  _drag() {
    const c = this.hit, o = this.orig, d = this.t_of(this.finger.x) - this.t0;
    this.snap = -1;
    if (this.mode === "move" && c.kind === "main") {
      this.drop = 0;
      const t = this.t_of(this.finger.x);
      for (const m of P.of("main")) if (t >= m.start + m.dur / 2) this.drop = m.start + m.dur;
    } else if (this.mode === "move") {
      c.start = Math.max(0, this._snap(o.start + d, o.dur));
      const rows = this.rows().filter((r) => r[0] === c.kind), y = this.finger.y, n = P.lanes(c.kind);
      for (const r of rows) if (y >= r[2] && y < r[2] + H[c.kind] + 4) c.lane = r[1];
      const out = c.kind === "audio" ? y > rows.at(-1)[2] + H.audio + 6 : y < rows[0][2] - 6;
      if (out && P.clips.some((x) => x.id !== c.id && x.kind === c.kind && x.lane === n - 1)) c.lane = n;
    } else {
      const left = this.mode === "left", edge = o.start + (left ? 0 : o.dur), to = c.kind === "main" && left ? edge + d : this._snap(edge + d, 0);
      Object.assign(c, structuredClone(o));
      P.trim(c, left, to - edge);
      if (c.kind === "main" && left) c.start = o.start + o.dur - c.dur;  // الطرف يمشي مع الإصبع، وبعد الترك يتلاصق
      this.on.peek(left ? c.start + 0.01 : c.start + c.dur - 0.05);
    }
    this.draw();
  }
  _snap(t, dur) {
    let best = 10 / this.zoom, out = t;
    const pts = [0, this.time];
    for (const c of P.clips) if (c !== this.hit) pts.push(c.start, c.start + c.dur);
    for (const x of pts) for (const off of dur ? [0, dur] : [0]) { const d = Math.abs(t + off - x); if (d < best) { best = d; out = x - off; this.snap = x; } }
    return out;
  }
  /** الشاشة تمشي لحالها إذا وصل الإصبع للطرف */
  _auto() {
    if (this.auto) return;
    const go = () => {
      if (!["move", "left", "right"].includes(this.mode)) { this.auto = 0; return; }
      const x = this.finger.x, e = 44, v = x < e ? (x - e) / e : x > this.w - e ? (x - this.w + e) / e : 0;
      if (v && this.moved) { const t = clamp(this.time + (v * 9) / this.zoom, 0, Math.max(P.duration(), this.time)); if (t !== this.time) { this.time = t; this.on.slide(t); this._drag(); } }
      this.auto = requestAnimationFrame(go);
    };
    this.auto = requestAnimationFrame(go);
  }
  _cancel() {
    clearTimeout(this.hold);
    if (this.moved && this.orig && ["move", "left", "right"].includes(this.mode)) { Object.assign(this.hit, this.orig); P._undo.pop(); }
    this.lift = null; this.drop = this.snap = -1; this.on.peek(null);
  }
  _up(e, lost) {
    if (!this.touches.delete(e.pointerId)) return;
    clearTimeout(this.hold);
    const { mode, hit: c, orig: o } = this;
    if (mode === "pinch") { if (!this.touches.size) this.mode = ""; return; }
    this.mode = "";
    this.lift = null; this.snap = -1;
    if (mode === "press" && !lost) {
      if (this.node !== undefined) this.on.trans(this.node);
      else if (this.from.y < RULER) this._seek(this.t_of(this.from.x));
      else P.select(c && c.id !== P.sel ? c.id : -1);
    } else if (mode === "scrub") {
      const [a, b] = [this.trail[0], this.trail.at(-1)], dt = b[0] - a[0];
      if (dt > 10 && performance.now() - b[0] < 60) this._glide((b[1] - a[1]) / dt);
    } else if (this.moved && mode === "move") {
      if (c.kind === "main") P.move_main([c], this.drop > 0 ? this.drop + 0.0001 : 0); else P.place(c);
      P.touch();
    } else if (this.moved && (mode === "left" || mode === "right")) {
      this.on.peek(null);
      if (c.kind === "main") {  // إعادة التقصير مع ربط النصوص والأصوات اللي فوقه
        const d = mode === "left" ? o.dur - c.dur : c.dur - o.dur;
        Object.assign(c, o);
        P.trim_anchored(c, mode === "left", d);
        if (mode === "left") this._seek(Math.min(this.time, o.start + 0.001));
      } else P.place(c);
      P.touch();
    }
    this.drop = -1; this.moved = false;
    this.draw();
  }
  _glide(v) {
    if (Math.abs(v) < 0.15) return;
    this.v = clamp(v, -6, 6);
    let last = performance.now();
    const go = (now) => {
      if (!this.v) return;
      const dt = Math.min(40, now - last); last = now;
      const t = this.time - (this.v * dt) / this.zoom;
      this._seek(t);
      this.v *= 0.9965 ** dt;
      if (Math.abs(this.v) < 0.02 || t < 0 || t > P.duration()) { this.v = 0; return; }
      requestAnimationFrame(go);
    };
    requestAnimationFrame(go);
  }
}
