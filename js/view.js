// المعاينة باللمس: تحديد، تحريك، تكبير ولف بإصبعين، وقص الإطار
import { P, family } from "./project.js";
import { h } from "./ui.js";
import { fit_of, crop_of } from "./stage.js";
import { bounds } from "./text.js";
import { motion } from "./fx.js";

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

export class View {
  touches = new Map(); crop = null;
  /** on: {time(), dirty(), stop(), edit_text(clip)} */
  constructor(box, canvas, on) {
    this.box = box; this.canvas = canvas; this.on = on;
    this.sel = h("div.sel", { hidden: true }, h("i.grip"));
    this.gx = h("div.guide.gx", { hidden: true }); this.gy = h("div.guide.gy", { hidden: true });
    this.frame = h("div.frame", {}, this.gx, this.gy, this.sel);
    box.append(this.frame);
    box.addEventListener("pointerdown", (e) => this._down(e));
    box.addEventListener("pointermove", (e) => this._move(e));
    for (const k of ["pointerup", "pointercancel"]) box.addEventListener(k, (e) => this._up(e, k === "pointercancel"));
  }
  /** يضبط مقاس اللوحة داخل مساحتها. يرجع عرضها وطولها بالبكسل */
  layout(w, h2) {
    const k = Math.min(w / P.size.x, h2 / P.size.y);
    this.w = P.size.x * k; this.h = P.size.y * k; this.k = k;
    for (const e of [this.canvas, this.frame]) { e.style.width = this.w + "px"; e.style.height = this.h + "px"; }
    this.update();
  }
  /** مكان المقطع على اللوحة: منتصفه ومقاسه ولفته */
  geo(c) {
    const mo = motion(c, this.on.time() - c.start), s = c.kind === "text" ? bounds(c) : ((f) => ({ x: f.x * c.scale, y: f.y * c.scale }))(fit_of(c));
    return { x: (0.5 + c.x + mo.x) * this.w, y: (0.5 + c.y + mo.y) * this.h, w: s.x * mo.s * this.k, h: s.y * mo.s * this.k, r: c.rot + mo.r };
  }
  visible(c) { const t = this.on.time(); return c && c.kind !== "audio" && t >= c.start - 0.001 && t < c.start + c.dur; }
  update() {
    if (this.crop) return this._crop_draw();
    const c = P.selected(), on = this.visible(c) && !this.busy;
    this.sel.hidden = !on;
    if (!on) return;
    const g = this.geo(c);
    Object.assign(this.sel.style, { width: g.w + "px", height: g.h + "px", transform: `translate(${g.x - g.w / 2}px, ${g.y - g.h / 2}px) rotate(${g.r}deg)` });
    // مقطع مغطي الشاشة: المقبض يبقى ظاهر داخلها
    const grip = this.sel.firstChild, big = g.w >= this.w - 8 && g.h >= this.h - 8 && !g.r;
    this.sel.classList.toggle("big", big);
    grip.style.transform = big ? `translate(${Math.min(0, this.w - (g.x + g.w / 2)) - 14}px, ${Math.min(0, this.h - (g.y + g.h / 2)) - 14}px)` : "";
  }
  _at(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  _inside(c, p, pad = 0) {
    const g = this.geo(c), a = (-g.r * Math.PI) / 180, dx = p.x - g.x, dy = p.y - g.y;
    return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= g.w / 2 + pad && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= g.h / 2 + pad;
  }
  _top(p) {
    for (const k of ["text", "overlay", "main"]) {
      const hit = P.of(k).filter((c) => this.visible(c) && this._inside(c, p, k === "text" ? 8 : 0)).sort((a, b) => b.lane - a.lane)[0];
      if (hit) return hit;
    }
  }
  _down(e) {
    if (e.target.closest("button, label")) return;
    this.box.setPointerCapture(e.pointerId);
    const p = this._at(e);
    this.touches.set(e.pointerId, p);
    if (this.crop) return this._crop_down(e, p);
    this.on.stop();
    const s = P.selected(), mine = this.visible(s);
    if (this.touches.size === 2 && mine) { this._begin(s); const [a, b] = [...this.touches.values()]; this.two = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; this.mode = "two"; return; }
    if (this.touches.size > 1) return;
    this.from = p; this.moved = false;
    if (e.target.classList.contains("grip")) { this._begin(s); this.mode = "grip"; const g = this.geo(s); this.two = { x: g.x, y: g.y, d: Math.hypot(p.x - g.x, p.y - g.y) || 1, a: Math.atan2(p.y - g.y, p.x - g.x) }; return; }
    this.top = this._top(p);
    // المحدد أولى بالإصبع حتى لو فوقه شي ثاني
    const c = mine && this._inside(s, p, 12) && !(this.top && this.top.kind === "text" && s.kind === "main") ? s : this.top;
    this.mode = c && (c === s || c.kind !== "main") ? "drag" : "tap";
    this.c = c;
  }
  _begin(c) { this.c = c; this.moved = false; this.orig = P.mates(c).map((m) => [m, { x: m.x, y: m.y, scale: m.scale, rot: m.rot }]); }
  _start() { if (!this.moved) { this.moved = true; P.mark(); } }
  _move(e) {
    if (!this.touches.has(e.pointerId)) return;
    const p = this._at(e);
    this.touches.set(e.pointerId, p);
    if (this.crop) return this._crop_move(e, p);
    if (this.mode === "drag" || this.mode === "tap") {
      const dx = p.x - this.from.x, dy = p.y - this.from.y;
      if (!this.moved && Math.hypot(dx, dy) < 6) return;
      if (this.mode === "tap") { this.moved = true; return; }
      if (!this.moved) { if (this.c.id !== P.sel) P.select(this.c.id); this._begin(this.c); this._start(); }
      const o = this.orig.find(([m]) => m === this.c)[1];
      let x = o.x + dx / this.w, y = o.y + dy / this.h;
      const near = 7 / this.w, nx = Math.abs(x) < near, ny = Math.abs(y) < (near * this.w) / this.h;  // لصق على النص مع خط يبين
      if (nx) x = 0;
      if (ny) y = 0;
      this.gx.hidden = !nx; this.gy.hidden = !ny;
      for (const [m, q] of this.orig) { m.x = q.x + x - o.x; m.y = q.y + y - o.y; }
    } else if (this.mode === "two" || this.mode === "grip") {
      let d, a, mx = 0, my = 0;
      if (this.mode === "two") {
        if (this.touches.size < 2) return;
        const [u, v] = [...this.touches.values()];
        d = Math.hypot(u.x - v.x, u.y - v.y); a = Math.atan2(v.y - u.y, v.x - u.x); mx = (u.x + v.x) / 2 - this.two.x; my = (u.y + v.y) / 2 - this.two.y;
      } else { d = Math.hypot(p.x - this.two.x, p.y - this.two.y); a = Math.atan2(p.y - this.two.y, p.x - this.two.x); }
      this._start();
      const k = d / this.two.d, turn = ((((a - this.two.a) * 180) / Math.PI + 540) % 360) - 180;
      for (const [m, q] of this.orig) {
        m.scale = clamp(q.scale * k, 0.1, 5);
        let r = q.rot + turn;
        for (const s of [-180, -90, 0, 90, 180]) if (Math.abs(r - s) < 5) r = s;  // اللف يلصق على الزوايا المستقيمة
        m.rot = ((r + 540) % 360) - 180;
        m.x = q.x + mx / this.w; m.y = q.y + my / this.h;
      }
    }
    this.update();
    this.on.dirty();
  }
  _up(e, lost) {
    if (!this.touches.delete(e.pointerId)) return;
    if (this.crop) { this.grab = null; return; }
    this.gx.hidden = this.gy.hidden = true;
    if (this.touches.size) { if (this.mode === "two") this.mode = "rest"; return; }
    if (this.moved && this.mode !== "tap") P.emit("changed");
    else if (!this.moved && !lost && (this.mode === "drag" || this.mode === "tap")) {
      const now = performance.now(), c = this.top;
      if (c && c.kind === "text" && c.id === P.sel && now - (this.last ?? 0) < 500) this.on.edit_text(c);
      else P.select(c ? c.id : -1);
      this.last = now;
    }
    this.mode = ""; this.moved = false;
  }

  // ---------- قص الإطار ----------
  /** يفتح القص على مقطع. done(مستطيل القص أو null) */
  open_crop(c, done) {
    const m = P.info(c), k = Math.min(this.w / m.w, this.h / m.h);
    this.crop = { c, done, r: [...crop_of(c)], w: m.w * k, h: m.h * k, ratio: 0 };
    this.pane = h("div.crop", {}, h("div.cut", {}, h("u"), h("u"), ...["tl", "tr", "bl", "br"].map((q) => h("b." + q))));
    this.frame.append(this.pane);
    this.sel.hidden = true;
    this._crop_draw();
  }
  /** نسبة القص: 0 حر */
  crop_ratio(v) {
    const o = this.crop;
    o.ratio = v ? v / (o.w / o.h) : 0;
    if (v) {
      const [x, y, w, hh] = o.r, cx = x + w / 2, cy = y + hh / 2;
      let nw = w, nh = w / o.ratio;
      if (nh > 1) { nh = 1; nw = nh * o.ratio; }
      if (nw > 1) { nw = 1; nh = nw / o.ratio; }
      o.r = [clamp(cx - nw / 2, 0, 1 - nw), clamp(cy - nh / 2, 0, 1 - nh), nw, nh];
    } else o.r = [0, 0, 1, 1];
    this._crop_draw();
  }
  _crop_draw() {
    const o = this.crop, x0 = (this.w - o.w) / 2, y0 = (this.h - o.h) / 2;
    Object.assign(this.pane.firstChild.style, { left: x0 + o.r[0] * o.w + "px", top: y0 + o.r[1] * o.h + "px", width: o.r[2] * o.w + "px", height: o.r[3] * o.h + "px" });
  }
  _crop_down(e, p) {
    if (this.touches.size > 1) return;
    const o = this.crop, x0 = (this.w - o.w) / 2, y0 = (this.h - o.h) / 2, L = x0 + o.r[0] * o.w, T = y0 + o.r[1] * o.h, R = L + o.r[2] * o.w, B = T + o.r[3] * o.h, near = (a, b) => Math.abs(a - b) < 26;
    const l = near(p.x, L), r = near(p.x, R) && !l, t = near(p.y, T), b = near(p.y, B) && !t;
    this.grab = { l, r, t, b, all: !(l || r || t || b), from: p, r0: [...o.r] };
  }
  _crop_move(e, p) {
    const g = this.grab, o = this.crop;
    if (!g) return;
    const dx = (p.x - g.from.x) / o.w, dy = (p.y - g.from.y) / o.h;
    let [x, y, w, hh] = g.r0;
    if (g.all) { x = clamp(x + dx, 0, 1 - w); y = clamp(y + dy, 0, 1 - hh); }
    else {
      let L = x, T = y, R = x + w, B = y + hh;
      if (g.l) L = clamp(L + dx, 0, R - 0.05);
      if (g.r) R = clamp(R + dx, L + 0.05, 1);
      if (g.t) T = clamp(T + dy, 0, B - 0.05);
      if (g.b) B = clamp(B + dy, T + 0.05, 1);
      if (o.ratio) {
        let nw = R - L, nh = nw / o.ratio;
        if ((g.t || g.b) && !(g.l || g.r)) { nh = B - T; nw = nh * o.ratio; }
        const s = Math.min(1, (g.l ? R : 1 - L) / nw, (g.t ? B : 1 - T) / nh);
        nw *= s; nh *= s;
        if (g.l) L = R - nw; else R = L + nw;
        if (g.t) T = B - nh; else B = T + nh;
      }
      [x, y, w, hh] = [L, T, R - L, B - T];
    }
    o.r = [x, y, w, hh];
    this._crop_draw();
  }
  close_crop(keep) {
    const o = this.crop;
    this.crop = null; this.touches.clear(); this.pane.remove();
    const full = o.r[2] > 0.995 && o.r[3] > 0.995;
    o.done(keep ? (full ? null : o.r.map((v) => +v.toFixed(4))) : undefined);
    this.update();
  }
}
