// رسم النصوص والكابشن كلمة كلمة، من اليمين لليسار، مع الحركات (text_layer.gd)
import { P } from "./project.js";
import { FONTS_AR, FONTS_EN, METRICS } from "./lists.js";
import { motion, back } from "./fx.js";

const FONTS = { ...FONTS_AR, ...FONTS_EN }, faces = new Map(), clamp = (v) => Math.min(Math.max(v, 0), 1);
const pen = document.createElement("canvas").getContext("2d");
let widths = new Map(), version = 0;

/** يجيب الخط أول ما ينحتاج. الخطوط 18 ميقا، فما تنزل كلها */
export function load_font(name) {
  if (!FONTS[name]) name = "Lalezar";
  if (!faces.has(name)) {
    const f = new FontFace("mj-" + name, `url(fonts/${name}.ttf)`, FONTS[name][1] ? { weight: "100 900" } : {});
    faces.set(name, f.load().then((x) => { document.fonts.add(x); widths.clear(); version++; return true; }, () => { faces.delete(name); return false; }));
  }
  return faces.get(name);
}
export const font_css = (name, px) => `${FONTS[name]?.[1] || 400} ${px}px "mj-${name}", "mj-Lalezar", sans-serif`;
/** كل خطوط المشروع، للتصدير */
export const all_fonts = () => Promise.all(["Lalezar", ...P.clips.filter((c) => c.kind === "text").map((c) => c.font ?? "Lalezar")].map(load_font));

export const is_ar = (s) => /[\u0590-\u08ff\ufb50-\ufefc]/.test(s);
const latin = (s) => /[A-z]/.test(s);

function words_of(c) {
  if (c.words?.length) return c.words;
  const out = [];
  c.text.split("\n").forEach((line, i) => {
    if (i && out.length) out.at(-1).br = true;
    for (const w of line.split(" ")) if (w) out.push({ w, t: 0, d: c.dur });
  });
  return out;
}
function width(font, fs, s) {
  const k = font + fs + "|" + s;
  let w = widths.get(k);
  if (w === undefined) { pen.font = font_css(font, fs); widths.set(k, (w = pen.measureText(s).width)); }
  return w;
}

/** كلمات فيها x (بداية) و y (خط الأساس) و width، والحجم الكلي */
export function layout(c) {
  const f = c.font ?? "Lalezar", fs = Math.floor(c.size ?? 90), ws = words_of(c), rtl = is_ar(c.text);
  load_font(f);
  const m = METRICS[f] ?? METRICS.Lalezar, asc = Math.max(Math.ceil(m[0] * fs), Math.ceil(METRICS.Lalezar[0] * fs)), tall = Math.max(Math.ceil(m[0] * fs) + Math.ceil(m[1] * fs), Math.ceil(METRICS.Lalezar[0] * fs) + Math.ceil(METRICS.Lalezar[1] * fs));
  // الكلمة اللي تنطّ تكبر، فتحتاج مسافة أوسع وإلا لصقت في جارتها
  const gap = width(f, fs, " ") + fs * (c.cap === "bounce" ? 0.2 : 0.06), max = (P.size.x * 0.88) / Math.max(c.scale, 0.2);
  const lines = [[]], lw = [0];
  ws.forEach((o, i) => {
    const w = { w: o.w, t: o.t, d: o.d, i, width: width(f, fs, o.w) };
    if ((lines.at(-1).length && lw.at(-1) + gap + w.width > max) || (i && ws[i - 1].br)) { lines.push([]); lw.push(0); }
    lw[lw.length - 1] += w.width + (lines.at(-1).length ? gap : 0);
    lines.at(-1).push(w);
  });
  const lh = tall * 1.02, out = [];
  let y = -lh * lines.length * 0.5 + (lh - tall) * 0.5 + asc;
  lines.forEach((line, li) => {
    if (rtl) {  // الكلمات الإنجليزية المتتالية تبقى بترتيبها من اليسار لليمين
      const fixed = []; let run = [];
      for (const w of line) if (is_ar(w.w) || !latin(w.w)) { fixed.push(...run.reverse(), w); run = []; } else run.push(w);
      line = [...fixed, ...run.reverse()];
    }
    let x = lw[li] * (rtl ? 0.5 : -0.5);
    for (const w of line) { w.x = rtl ? x - w.width : x; w.y = y; x += rtl ? -(w.width + gap) : w.width + gap; out.push(w); }
    y += lh;
  });
  return [out, { x: Math.max(...lw), y: lh * lines.length }];
}

/** الحجم الظاهر بوحدات المشروع، لتحديد النص بالإصبع */
export function bounds(c) { const s = layout(c)[1]; return { x: s.x * c.scale + 40, y: s.y * c.scale + 20 }; }

const rgba = (h, a = 1) => { h = h.replace("#", ""); const n = (i) => parseInt(h.slice(i, i + 2), 16); return `rgba(${n(0)},${n(2)},${n(4)},${(h.length > 6 ? n(6) / 255 : 1) * a})`; };
const light = (h) => 0.2126 * parseInt(h.slice(0, 2), 16) + 0.7152 * parseInt(h.slice(2, 4), 16) + 0.0722 * parseInt(h.slice(4, 6), 16) > 0.45 * 255;

/** وش بينرسم للنص هذي اللحظة، كبيانات: نقارنها بالمرة اللي قبل وما نعيد الرسم إذا ما تغير شي */
function plan(c, lt) {
  if (!c.text?.trim()) return null;
  const mo = motion(c, lt), fs = Math.floor(c.size ?? 90), [ws, size] = layout(c), style = c.cap ?? "none", col = c.color ?? "ffffff", hot = c.hot ?? "ffc61a", shown = [];
  for (const w of ws) {
    const on = lt >= w.t && lt < w.t + w.d, age = lt - w.t, x = { w: w.w, x: w.x, y: w.y, width: w.width, s: 1, a: 1, dy: 0, col };
    switch (style) {
      case "karaoke": if (on) x.col = hot; break;
      case "box": x.box = on; break;
      case "bounce": if (on) { const j = Math.sin(clamp(age / 0.22) * Math.PI); x.col = hot; x.s = 1.06 + 0.22 * j; x.dy = -fs * 0.16 * j; } break;
      case "reveal": x.a = clamp(age / 0.08); x.s = age > 0 ? Math.max(0.01, back(age / 0.18)) : 0.01; if (on) x.col = hot; break;
      case "one": {
        const next = ws.find((o) => o.i === w.i + 1);
        if (age < 0 || (next && lt >= next.t)) continue;
        x.center = true; x.s = 1.35 * Math.max(0.2, back(age / 0.16)); if (w.i % 2) x.col = hot;
        break;
      }
      case "wave": x.dy = fs * 0.1 * Math.sin(lt * 6 - w.i * 0.9); if (on) x.col = hot; break;
      case "type": {
        if (age < 0) continue;
        const cut = [...w.w].slice(0, Math.ceil([...w.w].length * clamp(age / Math.max(w.d * 0.7, 0.05)))).join("");
        // تثبيت بداية الكلمة العربية على اليمين
        if (is_ar(cut)) { x.x += w.width - width(c.font ?? "Lalezar", fs, cut); x.width = w.width; }
        x.w = cut;
      }
    }
    shown.push(x);
  }
  return { x: P.size.x * (0.5 + c.x + mo.x), y: P.size.y * (0.5 + c.y + mo.y), s: c.scale * mo.s, r: c.rot + mo.r, a: c.opacity * mo.a, fs, font: c.font ?? "Lalezar", rtl: is_ar(c.text), size, shown,
    hot, stroke: Math.floor(c.stroke ?? 14), scol: c.stroke_color ?? "000000", shadow: c.shadow ?? true, box: c.box ? c.box_color ?? "000000cc" : "" };
}

function draw(g, d) {
  const { fs, shown } = d, box = (x, y, w, h, r, col) => { g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  g.save();
  g.translate(d.x, d.y); g.rotate((d.r * Math.PI) / 180); g.scale(d.s, d.s);
  g.globalAlpha = clamp(d.a);
  g.font = font_css(d.font, fs); g.direction = d.rtl ? "rtl" : "ltr"; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.lineJoin = "round";
  g.lineWidth = d.stroke / 2;  // نصف قطر الحدود في قودت ربع الرقم
  if (d.box) box(-d.size.x / 2 - fs * 0.4, -d.size.y / 2 - fs * 0.1, d.size.x + fs * 0.8, d.size.y + fs * 0.2, Math.floor(fs * 0.28), rgba(d.box));
  for (let ps = 0; ps < 3; ps++) for (const x of shown) {  // الظل ثم الحدود ثم اللون، حتى ما تغطي كلمة على جارتها
    g.save();
    if (!x.center) g.translate(x.x + x.width / 2, x.y - fs * 0.3 + x.dy);
    g.scale(x.s, x.s);
    const ox = -x.width / 2, oy = fs * 0.3;
    if (ps === 0) {
      if (x.box) box(-x.width / 2 - fs * 0.18, -fs * 0.52, x.width + fs * 0.36, fs * 1.08, Math.floor(fs * 0.22), rgba(d.hot));
      if (d.shadow && d.stroke) { g.strokeStyle = `rgba(0,0,0,${0.35 * x.a})`; g.strokeText(x.w, ox, oy + fs * 0.07); }
    } else if (ps === 1) {
      if (d.stroke && !x.box) { g.strokeStyle = rgba(d.scol, x.a); g.strokeText(x.w, ox, oy); }
    } else { g.fillStyle = x.box ? (light(d.hot) ? "#000" : "#fff") : rgba(x.col, x.a); g.fillText(x.w, ox, oy); }
    g.restore();
  }
  g.restore();
}

/** يرسم نص وسط لوحة صغيرة على قدّها: لبطاقات القوالب والخطوط والكابشن. fit: مقاس ثابت بدل ما يتغير مع الحركة */
export function sample(canvas, props, lt = 0.7, fit = null) {
  const c = { x: 0, y: 0, scale: 1, rot: 0, opacity: 1, dur: 3, start: 0, ...props, anim_in: "", anim_out: "" }, d = plan(c, lt), g = canvas.getContext("2d"), { width: w, height: h } = canvas;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
  if (!d) return;
  const pad = d.fs * (c.box ? 0.9 : 0.35) + (c.stroke ?? 0) * 0.5, k = fit ?? Math.min((w * 0.94) / (d.size.x + pad), (h * 0.94) / (d.size.y + pad * 0.6));
  g.translate(w / 2, h / 2); g.scale(k, k);
  draw(g, { ...d, x: 0, y: 0 });
  return k;
}

/** لوحة شفافة فوق الفيديو فيها كل النصوص */
export class TextLayer {
  constructor() { this.canvas = document.createElement("canvas"); this.g = this.canvas.getContext("2d"); this.sig = ""; this.empty = true; }
  /** يرجع true إذا تغيرت الصورة */
  show(list, w, h) {
    const plans = list.map(([c, lt]) => plan(c, lt)).filter(Boolean), sig = JSON.stringify([w, h, version, plans]);
    if (sig === this.sig) return false;
    this.sig = sig; this.empty = !plans.length;
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.g.setTransform(1, 0, 0, 1, 0, 0);
    this.g.clearRect(0, 0, w, h);
    this.g.setTransform(w / P.size.x, 0, 0, h / P.size.y, 0, 0);
    for (const p of plans) draw(this.g, p);
    return true;
  }
}
