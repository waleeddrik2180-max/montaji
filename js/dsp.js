// أدوات الصوت: مرشحات وضواغط بنفس معادلات ffmpeg، عشان الجوال يطلع نفس صوت نسخة الكمبيوتر
export const RATE = 48000;
export const pair = (n) => [new Float32Array(n), new Float32Array(n)];

/** مرشّح من الدرجة الثانية بمعادلات RBJ، نفس اللي في ffmpeg */
export function biquad(kind, f, q = kind === "bass" || kind === "treble" ? 0.5 : 0.707, g = 0) {
  const w = (2 * Math.PI * Math.min(f, RATE * 0.49)) / RATE, c = Math.cos(w), A = 10 ** (g / 40), al = Math.sin(w) / (2 * q), s = 2 * Math.sqrt(A) * al;
  const [b0, b1, b2, a0, a1, a2] = {
    lowpass: () => [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al],
    highpass: () => [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al],
    peak: () => [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A],
    bass: () => [A * (A + 1 - (A - 1) * c + s), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - s), A + 1 + (A - 1) * c + s, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - s],
    treble: () => [A * (A + 1 + (A - 1) * c + s), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - s), A + 1 - (A - 1) * c + s, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - s],
  }[kind]();
  const st = [[0, 0], [0, 0]], B0 = b0 / a0, B1 = b1 / a0, B2 = b2 / a0, A1 = a1 / a0, A2 = a2 / a0;
  return (chans) => {
    chans.forEach((x, k) => {
      let [z1, z2] = st[k];
      for (let i = 0; i < x.length; i++) { const v = x[i], y = B0 * v + z1; z1 = B1 * v - A1 * y + z2; z2 = B2 * v - A2 * y; x[i] = y; }
      st[k] = [Math.abs(z1) < 1e-20 ? 0 : z1, Math.abs(z2) < 1e-20 ? 0 : z2];
    });
    return chans;
  };
}

const KNEE = Math.sqrt(2.828427);
function hermite(x, x0, x1, p0, p1, m0, m1) {
  const w = x1 - x0, t = (x - x0) / w, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * m0 * w + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * m1 * w;
}
/** ضاغط ffmpeg: يرجع مقدار خفض كل عينة من مستوى المفتاح */
export function compressor({ threshold: th, ratio, attack = 20, release = 250 }) {
  const thr = Math.log(th), k0 = Math.log(th / KNEE), k1 = Math.log(th * KNEE), c1 = (k1 - thr) / ratio + thr, on = (th / KNEE) ** 2, at = Math.min(1, 4000 / (attack * RATE)), re = Math.min(1, 4000 / (release * RATE));
  let env = 0;
  return (l, r) => {
    const a = (Math.abs(l) + Math.abs(r)) / 2, v = a * a;
    env += (v - env) * (v > env ? at : re);
    if (env <= on) return 1;
    const s = Math.log(env) / 2;
    return Math.exp((s < k1 ? hermite(s, k0, k1, k0, c1, 1, 1 / ratio) : (s - thr) / ratio + thr) - s);
  };
}
/** بوابة ffmpeg: تسكّر الصوت اللي تحت الحد */
export function gate({ threshold: th, ratio, attack = 20, release = 250, range = 0 }) {
  const thr = Math.log(th), k0 = Math.log(th / KNEE), k1 = Math.log(th * KNEE), c0 = (k0 - thr) * ratio + thr, stop = (th * KNEE) ** 2, at = Math.min(1, 4000 / (attack * RATE)), re = Math.min(1, 4000 / (release * RATE));
  let env = 0;
  return (l, r) => {
    const a = (Math.abs(l) + Math.abs(r)) / 2, v = a * a;
    env += (v - env) * (v > env ? at : re);
    if (env >= stop) return 1;
    const s = Math.log(env + 1e-30) / 2;
    return Math.max(range, Math.exp(Math.min(0, (s > k0 ? hermite(s, k0, k1, c0, k1, ratio, 1) : (s - thr) * ratio + thr) - s)));
  };
}

const join = (list) => {
  const out = pair(list.reduce((n, x) => n + x[0].length, 0)); let o = 0;
  for (const x of list) { out[0].set(x[0], o); out[1].set(x[1], o); o += x[0].length; }
  return out;
};
// كل عقدة فيها pull(n): تعطيك العينات اللي بعدها بالترتيب
/** عقدة تعدّل الصوت وهو ماشي */
export const node = (src, f) => ({ pull: async (n) => f(await src.pull(n)) });
/** عقدة من دالة تطلّع قطع بالطول اللي يناسبها */
export function chunks(next) {
  let left = pair(0);
  return { async pull(n) {
    const got = [left]; let have = left[0].length;
    while (have < n) { const x = await next(); got.push(x); have += x[0].length; }
    const all = join(got);
    left = all.map((a) => a.slice(n));
    return all.map((a) => a.subarray(0, n));
  } };
}
/** يخلي العقدة تنقرأ من مكان معيّن. القراءة لقدام بس، واللي قبل البداية سكوت */
export function reader(src) {
  let buf = pair(0), at = 0;
  return async (a, n) => {
    const more = a + n - at - buf[0].length, out = pair(n);
    if (more > 0) buf = join([buf, await src.pull(more)]);
    if (a > at) { buf = buf.map((b) => b.slice(a - at)); at = a; }
    if (a + n > at) out.forEach((o, k) => o.set(buf[k].subarray(0, a + n - at), at - a));
    return out;
  };
}

/** يسرّع أو يبطّئ بدون ما تتغير طبقة الصوت: يلصق قطع 15 جزء من الألف في أقرب مكان تتطابق فيه الموجة */
export function stretch(read, from, speed) {
  const H = 720, S = 480; let x = from, tail = null;
  return chunks(async () => {
    const seg = await read(Math.round(x) - S, 2 * H + 2 * S);
    x += H * speed;
    let best = S;
    if (tail) {
      const mono = new Float32Array(seg[0].length), want = new Float32Array(H);
      for (let i = 0; i < mono.length; i++) mono[i] = seg[0][i] + seg[1][i];
      for (let i = 0; i < H; i++) want[i] = tail[0][i] + tail[1][i];
      const score = (d, step) => { let xy = 0, yy = 1e-9; for (let i = 0; i < H; i += step) { const y = mono[d + i]; xy += want[i] * y; yy += y * y; } return xy / Math.sqrt(yy); };
      let top = -Infinity;
      for (let d = 0; d <= 2 * S; d += 6) { const s = score(d, 6); if (s > top) { top = s; best = d; } }
      top = -Infinity;
      const mid = best;
      for (let d = Math.max(0, mid - 6); d <= Math.min(2 * S, mid + 6); d++) { const s = score(d, 2); if (s > top) { top = s; best = d; } }
    }
    const out = seg.map((s) => s.slice(best, best + H));
    if (tail) for (let i = 0; i < H; i++) { const w = 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / H); out[0][i] = out[0][i] * w + tail[0][i] * (1 - w); out[1][i] = out[1][i] * w + tail[1][i] * (1 - w); }
    tail = seg.map((s) => s.slice(best + H, best + 2 * H));
    return out;
  });
}

/** يقرأ الصوت أسرع أو أبطأ، فتتغير طبقته ومدته سوا */
export function resample(src, p) {
  const T = 16, PH = 256, cut = 0.95 * Math.min(1, 1 / p), tab = new Float32Array((PH + 1) * 2 * T);
  for (let f = 0; f <= PH; f++) for (let j = 0; j < 2 * T; j++) {
    const d = j - T + 1 - f / PH, z = Math.PI * cut * d;
    tab[f * 2 * T + j] = Math.abs(d) >= T ? 0 : cut * (z ? Math.sin(z) / z : 1) * (0.5 + 0.5 * Math.cos((Math.PI * d) / T));
  }
  let buf = pair(T), pos = T;
  return { async pull(n) {
    const more = Math.ceil(pos + n * p) + T + 1 - buf[0].length, out = pair(n);
    if (more > 0) buf = join([buf, await src.pull(more)]);
    buf.forEach((b, c) => {
      const o = out[c];
      for (let i = 0; i < n; i++) {
        const x = pos + i * p, k = Math.floor(x), t = Math.round((x - k) * PH) * 2 * T, k0 = k - T + 1; let s = 0;
        for (let j = 0; j < 2 * T; j++) s += b[k0 + j] * tab[t + j];
        o[i] = s;
      }
    });
    pos += n * p;
    const old = Math.floor(pos) - T;
    if (old > 0) { buf = buf.map((b) => b.slice(old)); pos -= old; }
    return out;
  } };
}

/** تحويل فورييه في نفس المصفوفتين، والطول من قوى الاثنين. العكسي: run(im, re) ثم القسمة على n */
export class FFT {
  constructor(n) {
    this.n = n; this.c = new Float64Array(n / 2); this.s = new Float64Array(n / 2); this.r = new Uint32Array(n);
    for (let i = 0; i < n / 2; i++) { this.c[i] = Math.cos((2 * Math.PI * i) / n); this.s[i] = -Math.sin((2 * Math.PI * i) / n); }
    for (let i = 1; i < n; i++) this.r[i] = (this.r[i >> 1] >> 1) | (i & 1 ? n >> 1 : 0);
  }
  run(re, im) {
    const { n, c, s, r } = this;
    for (let i = 0; i < n; i++) { const j = r[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let h = 1, st = n >> 1; h < n; h <<= 1, st >>= 1) for (let k = 0, w = 0; k < h; k++, w += st) {
      const wr = c[w], wi = s[w];
      for (let a = k, b = k + h; a < n; a += 2 * h, b += 2 * h) { const x = re[b] * wr - im[b] * wi, y = re[b] * wi + im[b] * wr; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; }
    }
  }
  /** من نص الطيف [0..n/2] لصوت، والناتج في re */
  back(re, im) {
    const { n } = this;
    im[0] = im[n / 2] = 0;
    for (let k = 1; k < n / 2; k++) { re[n - k] = re[k]; im[n - k] = -im[k]; }
    this.run(im, re);
    for (let i = 0; i < n; i++) re[i] /= n;
  }
}
/** يعدّل الترددات على نوافذ متداخلة: f(طيف الجهتين [[re,im],[re,im]], أول عينة في النافذة) */
export function spectral(src, N, hop, f) {
  const fft = new FFT(N), w = Float64Array.from({ length: N }, (_, i) => Math.sin((Math.PI * i) / N)), inp = pair(N), acc = pair(N), scale = (2 * hop) / N;
  let at = -Math.ceil((N - hop) / hop) * hop, more = N + at;  // أول نافذة تبدأ قبل الصوت عشان بدايته تطلع كاملة
  return chunks(async () => {
    for (;;) {
      const x = await src.pull(more), spec = inp.map((b, c) => { b.copyWithin(0, more); b.set(x[c], N - more); const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = b[i] * w[i]; fft.run(re, im); return [re, im]; });
      f(spec, at);
      const out = spec.map(([re, im], c) => {
        const a = acc[c]; fft.back(re, im);
        for (let i = 0; i < N; i++) a[i] += re[i] * scale * w[i];
        const o = a.slice(0, hop); a.copyWithin(0, hop); a.fill(0, N - hop);
        return o;
      });
      at += hop; more = hop;
      if (at > 0) return out;
    }
  });
}
/** يغيّر طبقة الصوت والمدة ثابتة. keep: بصمة الصوت تبقى مثل ما هي، فيطلع نفس الشخص */
export function pitch(src, p, keep) {
  if (keep) {
    const N = 2048, M = N / 2, fft = new FFT(N);
    src = spectral(src, N, 512, (s) => {
      const e = new Float64Array(N), z = new Float64Array(N);
      for (let k = 0; k <= M; k++) e[k] = e[(N - k) % N] = Math.log(s[0][0][k] ** 2 + s[0][1][k] ** 2 + s[1][0][k] ** 2 + s[1][1][k] ** 2 + 1e-12) / 2;
      fft.run(e, z); e.fill(0, 69, N - 68); z.fill(0); fft.run(e, z);  // غلاف الطيف بدون نغمة الصوت
      for (let k = 0; k <= M; k++) { const j = Math.round(k * p), g = j > M ? 0 : Math.min(4, Math.exp((e[j] - e[k]) / N)); for (const [re, im] of s) { re[k] *= g; im[k] *= g; } }
    });
  }
  return resample(stretch(reader(src), 0, 1 / p), p);
}
/** صدى مكان: يضرب الصوت في استجابة المكان [يسار، يمين] على دفعات */
export function convolve(src, ir) {
  const B = 4096, N = 2 * B, fft = new FFT(N), hist = pair(N), past = [[], []];
  const spec = (x) => { const re = new Float64Array(N), im = new Float64Array(N); re.set(x); fft.run(re, im); return [Float32Array.from(re.subarray(0, B + 1)), Float32Array.from(im.subarray(0, B + 1))]; };
  const H = (ir.parts ??= ir.map((x) => Array.from({ length: Math.ceil(x.length / B) }, (_, p) => spec(x.subarray(p * B, (p + 1) * B)))));
  return chunks(async () => {
    const x = await src.pull(B);
    return hist.map((h, c) => {
      h.copyWithin(0, B); h.set(x[c], B);
      past[c].unshift(spec(h)); past[c].length = Math.min(past[c].length, H[c].length);
      const yr = new Float64Array(N), yi = new Float64Array(N);
      past[c].forEach(([xr, xi], p) => { const [hr, hi] = H[c][p]; for (let k = 0; k <= B; k++) { yr[k] += xr[k] * hr[k] - xi[k] * hi[k]; yi[k] += xr[k] * hi[k] + xi[k] * hr[k]; } });
      fft.back(yr, yi);
      return Float32Array.from(yr.subarray(B));
    });
  });
}
