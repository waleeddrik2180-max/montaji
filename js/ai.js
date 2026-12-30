// الصمت والكابشن. نفس حساب نسخة الكمبيوتر (ai.gd)
import { P } from "./project.js";
const WIN = 0.02;

export function normal(w) {
  let s = "";
  for (const ch of w.toLowerCase()) {
    const u = ch.codePointAt(0);
    if ((u >= 0x64b && u <= 0x652) || u === 0x640 || "،,.؟?!؛;:\"'«»…-()".includes(ch)) continue;
    s += "أإآٱ".includes(ch) ? "ا" : ch === "ة" ? "ه" : ch === "ى" ? "ي" : ch;
  }
  return s;
}

/** الحد الفاصل بين الكلام والسكوت، محسوب من التسجيل نفسه. sens: 0 متساهل .. 1 شديد */
export function threshold(env, sens) {
  const s = Float32Array.from(env).sort(), lo = Math.max(s[Math.floor(s.length * 0.08)], -65), hi = s[Math.floor(s.length * 0.92)];
  return lo + Math.max(hi - lo, 6) * (0.2 + 0.4 * sens);
}
export const silent = (m) => !m.env || m.env.every((v) => v < -60);

/** فترات الصمت بزمن الملف: [[من, إلى], ...] */
export function silences(m, min_len, sens, pad) {
  if (silent(m)) return [];  // وإلا انحذف المقطع كامل
  const env = m.env, th = threshold(env, sens), out = [];
  let from = 0, loud = 0;
  for (let i = 0; i <= env.length; i++) {
    if (i < env.length && env[i] < th) { loud = 0; continue; }
    loud++;
    if (loud < 3 && i < env.length) continue;  // نقرة أقصر من 60 جزء من الألف ما تنحسب كلام
    const to = i < env.length ? i - loud + 1 : env.length;
    if ((to - from) * WIN >= min_len) {
      const a = from * WIN + (from > 0 ? pad : 0), b = to * WIN - (to < env.length ? pad : 0);
      if (b - a > 0.05) out.push([a, b]);
    }
    from = i + 1;
  }
  return out;
}

export function speech_clips() {
  const loud = (k) => P.of(k).filter((c) => P.has_audio(c) && c.vol > 0), a = loud("main");
  return a.length ? a : loud("audio");
}

/** كلمات مكتوبة على التايم لاين: [{w, s, e, stop}] تصير مقاطع كابشن، بحد أقصى per كلمة */
export function place_captions(ws, style, per) {
  P.clips = P.clips.filter((c) => !c.auto);
  let n = 0;
  for (let i = 0; i < ws.length; n++) {
    let j = i + 1;
    while (j < ws.length && j - i < per && ws[j].s - ws[j - 1].e < 0.55 && j - i < ws[j - 1].stop) j++;
    const t0 = ws[i].s, t1 = Math.max(t0 + 0.15, Math.min(ws[j - 1].e + 0.3, ws[j]?.s ?? Infinity)), words = [];
    for (let k = i; k < j; k++) words.push({ w: ws[k].w, t: ws[k].s - t0, d: Math.max(0.05, (k + 1 < j ? ws[k + 1].s : t1) - ws[k].s) });
    const c = P.make("text", t0, t1 - t0, { ...style, text: words.map((w) => w.w).join(" "), words, auto: true });
    P.place(c);
    P.clips.push(c);
    i = j;
  }
  return n;
}

/** يوزّع نص مكتوب على أماكن الكلام: كل كلمة وقتها على قد حروفها، والسكتات تنقفز */
export function spread(text) {
  const words = text.split(/\s+/).filter((w) => normal(w));
  const talk = [];
  for (const c of speech_clips()) {
    const m = P.info(c), end = c.in + c.dur * c.speed, quiet = m.env ? silences(m, 0.3, 0.3, 0.02) : [];
    let a = c.in;
    const put = (b) => { if (b - a > 0.08) talk.push([c.start + (a - c.in) / c.speed, c.start + (b - c.in) / c.speed]); };
    for (const [q0, q1] of quiet) { if (q1 <= a || q0 >= end) continue; put(q0); a = Math.max(a, q1); }
    put(end);
  }
  if (!talk.length) talk.push([0, Math.max(P.duration(), words.length * 0.35)]);
  const weight = (w) => normal(w).length + 1.5 + (/[،,]$/.test(w) ? 1 : 0) + (/[.؟?!…]$/.test(w) ? 2 : 0);
  const total = talk.reduce((n, [a, b]) => n + b - a, 0), sum = words.reduce((n, w) => n + weight(w), 0);
  // موضع على الكلام المتصل -> وقته على التايم لاين
  const when = (x, end) => { for (const [a, b] of talk) { if (x < b - a || (end && x <= b - a + 1e-6)) return a + x; x -= b - a; } return talk.at(-1)[1]; };
  let x = 0;
  return words.map((w) => {
    const s = when(x);
    x += (weight(w) / sum) * total;
    const e = when(x, true);
    return { w: w.replace(/[،,.]+$/, ""), s, e: Math.max(e, s + 0.05), stop: /[.؟?!…]$/.test(w) ? 1 : /[،,]$/.test(w) ? 3 : 99 };
  });
}
