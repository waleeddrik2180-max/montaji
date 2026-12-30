// مؤثرات الصوت (voices.gd): يقرأ نفس سلاسل نسخة الكمبيوتر ويبنيها عقد تشتغل على الجوال، والحساب مثل فلاتر ffmpeg
import { VOICE_GROUPS } from "./lists.js";
import { RATE, pair, node, chunks, biquad, compressor, gate, reader, stretch, resample, FFT, spectral, pitch, convolve } from "./dsp.js";

const TAU = 2 * Math.PI, ms = (v) => Math.round((v * RATE) / 1000), nums = (v) => String(v).split("|").map(Number);
/** يعدّل كل جهة لحالها: make(رقم الجهة) ترجع دالة تاخذ عينة وترجع عينة */
const each = (src, make) => { const f = [make(0), make(1)]; return node(src, (x) => { x.forEach((b, c) => { const g = f[c]; for (let i = 0; i < b.length; i++) b[i] = g(b[i]); }); return x; }); };
/** يضرب الجهتين في مقدار يتغير مع الوقت */
const level = (src, g) => { let k = 0; return node(src, ([l, r]) => { for (let i = 0; i < l.length; i++) { const v = g(k++, l[i], r[i]); l[i] *= v; r[i] *= v; } return [l, r]; }); };
const squash = (src, o) => { const g = compressor(o), up = o.makeup ?? 1; return level(src, (_, l, r) => g(l, r) * up); };
/** جدول موجة مثل ffmpeg: ناعمة أو مثلثة */
const wave = (n, lo, hi, phase, tri) => { n = Math.trunc(n); const o = Math.floor((phase / TAU) * n + 0.5); return Float64Array.from({ length: n }, (_, i) => { const p = ((i + o) % n) / n, d = 2 * p; return (tri ? (p < 0.25 ? d + 0.5 : p < 0.75 ? 1.5 - d : d - 1.5) : (Math.sin(p * TAU) + 1) / 2) * (hi - lo) + lo; }); };
/** صوت مولّد، نفس الشي في الجهتين */
const bed = (f) => { let k = 0; return { pull: async (n) => { const o = Float32Array.from({ length: n }, () => f(k++ / RATE)); return [o, o.slice()]; } }; };
const noise = () => Math.random() * 2 - 1;

// المعادلات المكتوبة داخل السلاسل: [كم عينة تثبت القيمة, الدالة]
const LEVELS = {
  "if(lt(sin(t*23)+sin(t*37.7),-0.75),0,1)": (t) => (Math.sin(t * 23) + Math.sin(t * 37.7) < -0.75 ? 0 : 1),
  "if(lt(sin(t*61)*sin(t*13.7),-0.72),0.12,1)": (t) => (Math.sin(t * 61) * Math.sin(t * 13.7) < -0.72 ? 0.12 : 1),
  "if(lt(mod(t,0.2),0.11),1,0)": (t) => (t % 0.2 < 0.11 ? 1 : 0),
};
const BEDS = {
  "0.012*sin(2*PI*50*t)+0.008*sin(2*PI*100*t)+0.01*(random(0)-0.5)": (t) => 0.012 * Math.sin(TAU * 50 * t) + 0.008 * Math.sin(TAU * 100 * t) + 0.005 * noise(),
  "if(gt(random(0),0.99965),random(1)-0.5,0)+0.006*(random(2)-0.5)": () => (Math.random() > 0.99965 ? noise() / 2 : 0) + 0.003 * noise(),
};
const SPECTRA = {
  128: ([re, im], k) => { const m = 1.16 * Math.hypot(re[k], im[k]); re[k] = m * Math.cos(noise() * 6.28); im[k] = m * Math.sin(noise() * 6.28); },
  512: ([re, im], k) => { im[k] = Math.hypot(re[k], im[k]); re[k] = 0; },
  1024: ([re, im], k, t) => { const d = ((k * RATE) / 1024 - 900 - 750 * Math.sin(t * 9.4)) / 480, g = 1.8 * Math.exp(-d * d); re[k] *= g; im[k] *= g; },
};

/** معاملات محوّل هلبرت حق إزاحة التردد */
function hilbert(n) {
  const order = n * 2 + 1, k = Math.tan(((1 - 4 * (20 / RATE)) * Math.PI) / 4) ** 2, kk = (1 - k * k) ** 0.25, e = (0.5 * (1 - kk)) / (1 + kk), q = e * (1 + e ** 4 * (2 + e ** 4 * (15 + 150 * e ** 4))), out = [];
  for (let i = 0; i < n; i++) {
    const c = i + 1; let num = 0, den = 0.5;
    for (let j = 0, s = 1; j < 40; j++, s = -s) num += q ** (j * (j + 1)) * Math.sin(((2 * j + 1) * c * Math.PI) / order) * s;
    for (let j = 1, s = -1; j < 40; j++, s = -s) den += q ** (j * j) * Math.cos((2 * j * c * Math.PI) / order) * s;
    const w = ((num * q ** 0.25) / den) ** 2, x = Math.sqrt((1 - w * k) * (1 - w / k)) / (1 + w);
    out[(i >> 1) + (i & 1 ? n / 2 : 0)] = (1 - x) / (1 + x);
  }
  return out;
}

const F = {
  asetrate: ([x], a) => resample(x, a[0] / RATE),
  atempo: ([x], a) => stretch(reader(x), 0, a[0]),
  rubberband: ([x], a) => level(pitch(x, a.pitch, a.formant === "preserved"), () => 0.79),  // rubberband يطلع أخفض بديسبلين
  highpass: ([x], a) => node(x, biquad("highpass", a.f)),
  lowpass: ([x], a) => node(x, biquad("lowpass", a.f)),
  bass: ([x], a) => node(x, biquad("bass", a.f, undefined, a.g)),
  treble: ([x], a) => node(x, biquad("treble", a.f ?? 3000, undefined, a.g)),
  equalizer: ([x], a) => node(x, biquad("peak", a.f, a.w, a.g)),
  acompressor: ([x], a) => squash(x, a),
  agate: ([x], a) => { const g = gate(a); return level(x, (_, l, r) => g(l, r)); },
  amix: (all) => ({ pull: async (n) => { const [o, ...more] = await Promise.all(all.map((x) => x.pull(n))); for (const m of more) for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) o[c][i] += m[c][i]; return o; } }),
  asplit: ([x], a) => {
    const wait = Array.from({ length: a[0] || 2 }, () => []);
    let turn = Promise.resolve();
    return wait.map((mine) => chunks(() => (turn = turn.then(async () => {
      if (!mine.length) { const b = await x.pull(2400); for (const q of wait) q.push(b.map((c) => c.slice())); }
      return mine.shift();
    }))));
  },
  volume: ([x], a) => {
    const v = a[0];
    if (typeof v === "number") return level(x, () => v);
    if (v.endsWith("dB")) return F.volume([x], [10 ** (parseFloat(v) / 20)]);
    const f = LEVELS[v], n = x.frame; let g = 1;
    return level(x, (k) => (k % n ? g : (g = f(k / RATE))));
  },
  asetnsamples: ([x], a) => Object.assign(x, { frame: a.n }),
  tremolo: ([x], { f, d }) => { const T = wave(RATE / f + 0.5, 1 - d, 1, Math.PI / 2); return level(x, (k) => T[k % T.length]); },
  vibrato: ([x], { f, d }) => {
    const n = 240, T = wave(RATE / f + 0.5, 0, (n - 1) * d, 1.5 * Math.PI);
    return each(x, () => { const b = new Float32Array(n); let k = 480; return (v) => { const w = T[k % T.length], j = Math.floor(w), p = k++ % n, s = b[(p + j) % n], y = s + (w - j) * (b[(p + j + 1) % n] - s); b[p] = v; return y; }; });
  },
  flanger: ([x], { delay, depth, regen, width = 71, speed }) => {
    const n = Math.floor(((delay + depth) * RATE) / 1000 + 2.5), T = wave(RATE / speed, ms(delay), n - 2, 1.5 * Math.PI), fb = regen / 100, g = width / 100, dry = 1 / (1 + g), wet = (g / (1 + g)) * (1 - Math.abs(fb));
    return each(x, (c) => { const b = new Float32Array(n), o = Math.floor(c * T.length * 0.25 + 0.5); let k = 0, last = 0; return (v) => { const p = n - 1 - (k % n), d = T[(k++ + o) % T.length], j = Math.floor(d); b[p] = v + last * fb; const s = b[(p + j) % n]; last = s + (b[(p + j + 1) % n] - s) * (d - j); return v * dry + last * wet; }; });
  },
  chorus: ([x], a) => {
    const [ds, gs, sp, dp] = [a[2], a[3], a[4], a[5]].map(nums), n = Math.max(...ds.map((d, i) => Math.trunc(((d + dp[i]) * RATE) / 1000))), T = ds.map((_, i) => wave(RATE / sp[i], 0, Math.trunc((dp[i] * RATE) / 1000), 0).map((v) => Math.trunc(v + 0.5)));
    return each(x, () => { const b = new Float32Array(n); let k = 0; return (v) => { const p = k % n; let o = v * a[0]; for (let i = 0; i < T.length; i++) o += b[(n + p - T[i][k % T[i].length]) % n] * gs[i]; k++; b[p] = v; return o * a[1]; }; });
  },
  aphaser: ([x], a) => {
    const n = Math.floor((a.delay * RATE) / 1000 + 0.5), T = wave(RATE / a.speed + 0.5, 1, n, Math.PI / 2, true).map((v) => Math.trunc(v + 0.5));
    return each(x, () => { const b = new Float32Array(n); let k = 0; return (v) => { const y = v * a.in_gain + b[(k + T[k % T.length]) % n] * a.decay; b[++k % n] = y; return y * a.out_gain; }; });
  },
  aecho: ([x], a) => {
    const d = nums(a[2]).map((v) => Math.trunc((v * RATE) / 1000)), g = nums(a[3]), n = Math.max(...d);
    return each(x, () => { const b = new Float32Array(n); let k = 0; return (v) => { let o = v * a[0]; for (let i = 0; i < d.length; i++) o += b[(k + n - d[i]) % n] * g[i]; b[k++ % n] = v; return o * a[1]; }; });
  },
  adelay: ([x], a) => { const d = nums(a[0]).map(ms); return each(x, (c) => { const n = (a.all ? d[0] : d[c]) || 0, b = new Float32Array(n); let k = 0; return (v) => { if (!n) return v; const p = k++ % n, o = b[p]; b[p] = v; return o; }; }); },
  asoftclip: ([x], { type, threshold: t }) => { const f = { hard: (v) => Math.min(1, Math.max(-1, v)), tanh: Math.tanh, atan: (v) => (2 / Math.PI) * Math.atan(v) }[type]; return each(x, () => (v) => f(v / t) * t); },
  acrusher: ([x], { bits, samples = 1, mix }) => {
    const m = 2 ** bits - 1;
    return each(x, () => { let k = 0, last = 0; return (v) => {
      if (++k >= samples) { last = v; k = 0; }
      const u = mix * last + v * (1 - mix), y = u * m, r = Math.round(y), d = y - r, s = Math.abs(d), z = s <= 0.25 ? 0 : 0.5 * (Math.sin(Math.PI * ((s - 0.25) / 0.5) - Math.PI / 2) + 1), q = (r + Math.sign(d) * z) / m;
      return q + (u - q) * mix;
    }; });
  },
  apulsator: ([x], { mode, hz, amount }) => {
    const f = mode === "sine" ? (p) => Math.sin(p * TAU) : (p) => (p > 0.75 ? p * 4 - 4 : p > 0.25 ? 2 - p * 4 : p * 4);
    return each(x, (c) => { let k = 0; return (v) => v * ((f(((k++ * hz) / RATE + c / 2) % 1) * amount) / 2 + amount / 2 + 1 - amount); });
  },
  extrastereo: ([x], { m }) => node(x, ([l, r]) => { for (let i = 0; i < l.length; i++) { const a = (l[i] + r[i]) / 2; l[i] = a + m * (l[i] - a); r[i] = a + m * (r[i] - a); } return [l, r]; }),
  asubboost: ([x], { dry, wet, decay, feedback, cutoff }) => {
    const low = biquad("lowpass", cutoff, 0.5), n = ms(20), b = pair(n), up = [0, 0]; let k = 0;
    return node(x, (s) => {
      const y = low(s.map((c) => c.slice())), k0 = k;
      s.forEach((c, j) => { k = k0; for (let i = 0; i < c.length; i++) { const p = k++ % n, d = c[i] * dry, w = (b[j][p] = b[j][p] * decay + y[j][i] * feedback), t = Math.min(2, Math.max(0, (1 - Math.abs(d)) / Math.max(1e-9, Math.abs(w)))); up[j] = t < up[j] ? t : up[j] + (t - up[j]) * 1e-5; c[i] = (d + up[j] * w) * wet; } });
      return s;
    });
  },
  aexciter: ([x], { amount, drive }) => {
    const D = (v) => { v = Math.abs(v); return v > 1e-8 ? Math.sqrt(v) : 0; }, M = (v) => (Math.abs(v) > 1e-8 ? v : 0);
    const rd = 12 / drive, rb = ((rd / 10.5) * 780) / 33, kpa = D(2 * rd * rd - 1) + 1, kpb = (2 - kpa) / 2, ap = (rd * rd - kpa + 1) / 2, kc = kpa / D(2 * D(2 * rd * rd - 1) - 2 * rd * rd), sc = (0.1 * RATE) / (0.1 * RATE + 1), sq = kc * kc + 1, knb = -rb / D(sq), kna = (2 * kc * rb) / D(sq), an = (rb * rb) / sq, pw = 2 / (2 * knb + D(2 * kna + 4 * an - 1) + 1);
    const hp = [1, 2, 3, 4].map(() => biquad("highpass", 7500)), st = [[0, 0], [0, 0]];
    return node(x, (s) => {
      const w = hp[1](hp[0](s.map((c) => c.slice())));
      w.forEach((c, j) => { let [pm, po] = st[j]; for (let i = 0; i < c.length; i++) { const v = c[i], med = (v >= 0 ? D(ap + v * (kpa - v)) + kpb : -(D(an - v * (kna + v)) + knb)) * pw, y = sc * (med - pm + po); pm = M(med); po = M(y); c[i] = y; } st[j] = [pm, po]; });
      hp[3](hp[2](w));
      s.forEach((c, j) => { for (let i = 0; i < c.length; i++) c[i] += w[j][i] * amount; });
      return s;
    });
  },
  deesser: ([x], a) => {
    const over = RATE / 44100, power = a.i ** 5 * (8192 / over), top = 10 ** (((1 - a.m) * 48) / 20), amt = a.f ** 2 / over;
    return each(x, () => { let s1 = 0, s2 = 0, s3 = 0, flip = 0; const r = [1, 1], z = [0, 0]; return (v) => {
      s3 = s2; s2 = s1; s1 = v;
      const m1 = ((s1 - s2) * (s1 - s2)) / 1.3, m2 = ((s2 - s3) * (s1 - s2)) / 1.3, e = ((m1 - m2) * (m1 - m2)) / 1.3, at = 7 + e * 1024, want = Math.min(1 + power * power * e, power), back = 1 + 0.01 / want, o = (1 - Math.abs(v)) * amt;
      flip ^= 1;
      z[flip] += (v - z[flip]) * o;
      r[flip] = Math.min(top, r[flip] < want ? (r[flip] * at + want) / (at + 1) : 1 + (r[flip] - 1) / back);
      return z[flip] + (v - z[flip]) / r[flip];
    }; });
  },
  /** يوحّد العلو: كل 120 جزء من الألف لها مقدار رفع، منعّم مع اللي قبلها وبعدها */
  dynaudnorm: ([x], { f, g, m, p }) => {
    const n = ms(f), h = g >> 1, sg = (g / 2 - 1) / 3 + 1 / 3, W = Array.from({ length: g }, (_, i) => Math.exp(-((i - h) ** 2) / (2 * sg * sg))), sum = W.reduce((a, b) => a + b), wait = [], raw = Array(2 * h).fill(p);
    let old = p, k = 0;
    const low = (i) => (i < 0 ? 1 : Math.min(...raw.slice(i + h, i + h + g)));  // raw[i+2h] للقطعة رقم i
    return chunks(async () => {
      while (raw.length < k + 4 * h + 1) { const s = await x.pull(n); let top = 1e-9; for (const c of s) for (const v of c) top = Math.max(top, Math.abs(v)); raw.push(Math.min(p / top, m)); wait.push(s.map((c) => c.slice())); }
      let now = 0;
      for (let j = 0; j < g; j++) now += (W[j] / sum) * low(k + j - h);
      now = Math.min(now, raw[k + 2 * h]);
      const s = wait.shift(), a = old;
      for (const c of s) for (let i = 0; i < n; i++) c[i] *= a + ((now - a) * (i + 1)) / n;
      old = now; k++;
      return s;
    });
  },
  // shortcut: يصيد الطقات القصيرة (أقل من جزءين من الألف) بس، والخربشة الطويلة تحتاج حساب ffmpeg الكامل
  adeclick: ([x]) => {
    const n = 2400, E = 48; let buf = pair(E);
    return chunks(async () => {
      const s = await x.pull(buf[0].length < n + 2 * E ? n + 2 * E - buf[0].length : n);
      buf = buf.map((b, c) => { const o = new Float32Array(b.length + s[c].length); o.set(b); o.set(s[c], b.length); return o; });
      for (const b of buf) {
        const d = new Float32Array(b.length); let e = 0;
        for (let i = 2; i < b.length; i++) d[i] = Math.abs(b[i] - 2 * b[i - 1] + b[i - 2]);
        const bar = Math.max(0.02, 12 * Float32Array.from(d).sort()[Math.floor(d.length * 0.6)]);
        for (let i = E; i < n + E; i++) {
          if (d[i] < bar) continue;
          e = i; for (let j = i; j < Math.min(i + E, b.length - 4); j++) if (d[j] >= bar) e = j;
          const a = i - 3, z = e + 3; for (let j = a + 1; j < z; j++) { const t = (j - a) / (z - a), u = t * t * (3 - 2 * t); b[j] = b[a] * (1 - u) + b[z] * u; }
          i = z;
        }
      }
      const out = buf.map((b) => b.slice(E, E + n));
      buf = buf.map((b) => b.slice(n));
      return out;
    });
  },
  afftfilt: ([x], { win_size: N, overlap }) => { const f = SPECTRA[N]; return spectral(x, N, Math.floor(N * (1 - overlap)), (s, at) => { for (const c of s) for (let k = 0; k <= N / 2; k++) f(c, k, at / RATE); }); },
  afreqshift: ([x], { shift }) => {
    const C = hilbert(16), n = 8;
    return each(x, () => { const i1 = new Float64Array(16), i2 = new Float64Array(16), o1 = new Float64Array(16), o2 = new Float64Array(16); let k = 0;
      const run = (v, a, b) => { for (let j = a; j < b; j++) { const y = C[j] * (v + o2[j]) - i2[j]; i2[j] = i1[j]; i1[j] = v; o2[j] = o1[j]; o1[j] = y; v = y; } return v; };
      return (v) => { const I = run(v, 0, n); run(v, n, 2 * n); const t = TAU * (((shift * k++) / RATE) % 1); return I * Math.cos(t) - o2[2 * n - 1] * Math.sin(t); }; });
  },
  aeval: ([x], a) => { const f = +/PI\*(\d+)\*t/.exec(a[0])[1]; return level(x, (k) => Math.sin((TAU * f * k) / RATE)); },
  aevalsrc: (_, a) => bed(BEDS[a[0]]),
  anoisesrc: (_, a) => {
    const b = new Float64Array(7), P = [[0.99886, 0.0555179], [0.99332, 0.0750759], [0.969, 0.153852], [0.8665, 0.3104856], [0.55, 0.5329522], [-0.7616, -0.016898]];
    return bed(() => { const w = noise(); if (a.c === "white") return w * a.a; let s = b[6] + w * 0.5362; P.forEach(([k, g], i) => { s += b[i] = k * b[i] + w * g; }); b[6] = w * 0.115926; return s * 0.11 * a.a; });
  },
  aformat: ([x]) => x,
  aresample: ([x]) => x,
};

const ROOMS = new Map();
/** استجابة المكان من ملفها. إذا ما تحمّلت يبقى الصوت بدون صدى ونحاول المرة الجاية */
const room = (name) => ROOMS.get(name) ?? ROOMS.set(name, fetch(new URL(`../ir/${name}.wav`, import.meta.url)).then((r) => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).then((b) => { const s = new Int16Array(b, 44); return [0, 1].map((c) => Float32Array.from({ length: s.length / 2 }, (_, i) => s[2 * i + c] / 32768)); }).catch((e) => { console.warn("صدى", name, e); ROOMS.delete(name); return null; })).get(name);
const place = (x, name) => { let y; return { pull: async (n) => { if (!y) { const h = await room(name); y = h ? convolve(x, h) : x; } return y.pull(n); } }; };

/** يقسم النص عند حرف، إلا اللي بين علامتين */
const cut = (s, ch) => { const out = [""]; let q = false; for (const c of s) { if (c === "'") q = !q; if (c === ch && !q) out.push(""); else out[out.length - 1] += c; } return out; };
const args = (s) => { const a = {}; cut(s, ":").forEach((t, i) => { const [, k, v] = /^(?:(\w+)=)?(.*)$/s.exec(t), w = v.replace(/^'|'$/g, ""); a[k ?? i] = w !== "" && !isNaN(w) ? +w : w; }); return a; };
export function effect(src, key) {
  const [, chain, db] = Object.assign({}, ...Object.values(VOICE_GROUPS))[key] ?? [], pads = {};
  if (!chain) return src;
  let last = src;
  for (const part of cut(chain.replaceAll("{n}", ""), ";")) {
    const [, from, body, to] = /^((?:\[\w+\])*)(.*?)((?:\[\w+\])*)$/s.exec(part), names = (s) => s.match(/\w+/g) ?? [];
    let cur = from ? names(from).map((k) => pads[k]) : [last];
    for (const f of cut(body, ",")) {
      const [, name, rest] = /^([@\w]+)=?(.*)$/s.exec(f);
      cur = [name[0] === "@" ? place(cur[0], name.slice(1)) : F[name](cur, args(rest))].flat();
    }
    names(to).forEach((k, i) => { pads[k] = cur[i]; });
    if (!to) last = cur[0];
  }
  return db ? F.volume([last], [10 ** (db / 20)]) : last;
}

/** بصمة ضجيج المكان: متوسط أهدأ 40 لحظة في الملف */
function hiss(m, N, w, fft) {
  return (m.hiss ??= (async () => {
    const E = m.env, at = Array.from(E, (v, i) => [Math.max(v, E[i + 1] ?? 0, E[i + 2] ?? 0), i]).filter(([v]) => v > -85).sort((a, b) => a[0] - b[0]).slice(0, 40).map((x) => x[1]).sort((a, b) => a - b), out = new Float64Array(N / 2 + 1);
    for (const i of at) for (const c of await m.sound.read(Math.round(i * 0.02 * RATE), N)) { const re = Float64Array.from(c, (v, j) => v * w[j]), im = new Float64Array(N); fft.run(re, im); for (let k = 0; k <= N / 2; k++) out[k] += (re[k] ** 2 + im[k] ** 2) / at.length; }
    return out;
  })());
}
/** يشيل ضجيج المكان: كل تردد ينزل على قد قربه من بصمة الضجيج، ولا ينزل أكثر من 22 ديسبل */
function clean(src, m) {
  const N = 2048, M = N / 2, fft = new FFT(N), w = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((TAU * i) / N)), old = new Float64Array(M + 1), low = 10 ** (-22 / 20); let H;
  const y = spectral(src, N, 512, (s) => {
    const [[a, b], [c, d]] = s;
    for (let k = 0; k <= M; k++) {
      const snr = (a[k] ** 2 + b[k] ** 2 + c[k] ** 2 + d[k] ** 2) / (H[k] * 1.6 + 1e-9), pri = 0.96 * old[k] + 0.04 * Math.max(snr - 1, 0), g = Math.max(low, pri / (1 + pri));
      old[k] = g * g * snr;
      for (const [re, im] of s) { re[k] *= g; im[k] *= g; }
    }
  });
  return { pull: async (n) => { H ??= await hiss(m, N, w, fft); return y.pull(n); } };
}

/** صوت المقطع بعد إزالة الضوضاء والتوضيح والسرعة والمؤثر، بنفس ترتيب نسخة الكمبيوتر */
export function voice_chain(src, c, m) {
  if (c.denoise && m.env) src = clean(src, m);
  if (c.enhance) src = node(squash(node(src, biquad("highpass", 80)), { threshold: 0.1, ratio: 3, attack: 5, release: 90, makeup: 1.8 }), biquad("peak", 3500, 1, 3));
  if (Math.abs(c.speed - 1) > 0.001) src = stretch(reader(src), 0, c.speed);
  return c.voice ? effect(src, c.voice) : src;
}
