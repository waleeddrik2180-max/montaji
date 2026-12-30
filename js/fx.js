// أسماء المؤثرات والفلاتر وحسابات الحركة (fx.gd)
import { FX_GROUPS, FILTER_GROUPS, VOICE_GROUPS, SFX_GROUPS, ALSO, TRANS } from "./lists.js";
import { normal } from "./ai.js";

const flat = (groups, none) => Object.assign({ "": none }, ...Object.values(groups));
export const EFFECTS = flat(FX_GROUPS, "بدون"), FILTERS = flat(FILTER_GROUPS, ["بدون", {}]), VOICES = flat(VOICE_GROUPS, ["بدون", ""]), SOUNDS = flat(SFX_GROUPS, "");
delete SOUNDS[""];
const number = (d) => { const m = new Map(Object.keys(d).map((k, i) => [k, i])); return (k) => m.get(k ?? "") ?? 0; };
export const fx_no = number(EFFECTS), tr_no = number(TRANS);

/** مفاتيح كل اللي يطابق البحث: بالاسم أو المجموعة أو المفتاح الإنجليزي */
export function find(q, groups, names) {
  const words = normal(q).split(" ").filter(Boolean).map((w) => (w.length > 4 ? w.replace(/^ال/, "") : w)), out = [];
  for (const g in groups) for (const k in groups[g]) {
    const all = normal(`${names[k]} ${k} ${g} ${ALSO[k] ?? ""}`);
    if (words.every((w) => all.includes(w))) out.push(k);
  }
  return out;
}
export const group_of = (groups, k) => Object.keys(groups).find((g) => k in groups[g]) ?? Object.keys(groups)[0];

const clamp = (v) => Math.min(Math.max(v, 0), 1), TAU = Math.PI * 2;
export const back = (p) => { p = clamp(p) - 1; return p * p * (2.7 * p + 1.7) + 1; };
export const cubic = (p) => 1 - (1 - clamp(p)) ** 3;

/** إزاحة ونسبة حجم ودوران وشفافية عند الزمن lt داخل المقطع */
export function motion(c, lt) {
  const o = { x: 0, y: 0, s: 1, r: 0, a: 1 }, d = Math.min(0.45, c.dur * 0.4), p = clamp(lt / c.dur);
  edge(o, c.anim_in, lt / d);
  edge(o, c.anim_out, (c.dur - lt) / d);
  switch (c.loop) {
    case "zoomin": o.s *= 1 + 0.18 * p; break;
    case "zoomout": o.s *= 1.18 - 0.18 * p; break;
    case "pulse": o.s *= 1 + 0.05 * Math.sin(lt * TAU * 1.2); break;
    case "sway": o.r += 4 * Math.sin(lt * TAU * 0.6); break;
    case "float": o.y += 0.012 * Math.sin(lt * TAU * 0.5); break;
    case "shake": o.x += 0.006 * Math.sin(lt * 71); o.y += 0.006 * Math.sin(lt * 93);
  }
  return o;
}
function edge(o, kind, p) {
  if (!kind || p >= 1) return;
  const e = cubic(p);
  switch (kind) {
    case "fade": o.a *= e; break;
    case "pop": o.s *= Math.max(0.01, back(p)); o.a *= clamp(p * 4); break;
    case "up": o.y += (1 - e) * 0.25; o.a *= e; break;
    case "down": o.y -= (1 - e) * 0.25; o.a *= e; break;
    case "right": o.x += 1 - e; break;
    case "left": o.x -= 1 - e; break;
    case "spin": o.r += (1 - e) * -180; o.s *= Math.max(0.01, e); break;
    case "drop": o.y -= (1 - back(p)) * 0.8;
  }
}
