// الملفات: فحصها، لقطات الفيديو بالترتيب، الصوت بالقطعة، وصور التايم لاين
import { demux, Reader, adts } from "./mp4.js";
import { RATE } from "./dsp.js";

const BLOCK = 10;        // ثواني كل قطعة صوت مفكوكة
export const WIN = 0.02; // نافذة مستوى الصوت
const flags = new URLSearchParams(globalThis.location?.search ?? "");

// ---------- لقطات الفيديو ----------
/** يفك الفيديو لقطة لقطة بمعالج الجوال (WebCodecs). كل مقطع ظاهر له واحد. */
export class Frames {
  constructor(t, blob) {
    this.t = t; this.rd = new Reader(blob);
    this.order = Array.from({ length: t.n }, (_, i) => i).sort((a, b) => t.pts[a] - t.pts[b]);
    this.times = Float64Array.from(this.order, (i) => t.pts[i]);
    this.rank = new Uint32Array(t.n); this.order.forEach((i, r) => { this.rank[i] = r; });
    this.base = -Math.min(0, this.times[0]);
    this.stamp = Array.from(t.pts, (p) => Math.round((p + this.base) * 1e6));
    this.byStamp = new Map(this.stamp.map((s, i) => [s, this.rank[i]]));
    this.ahead = Math.min(10, Math.max(3, Math.floor(28e6 / (t.w * t.h * 1.5))));
    this.have = new Map(); this.late = null; this.goal = 0; this.next = -1; this.target = -1; this.gen = 0; this.fails = 0; this.waits = [];
  }
  /** رقم اللقطة الظاهرة عند هالوقت من الملف */
  index(time) {
    let a = 0, b = this.times.length - 1;
    while (a < b) { const m = (a + b + 1) >> 1; if (this.times[m] <= time + 0.0005) a = m; else b = m - 1; }
    return a;
  }
  /** أقرب شي جاهز للعرض، ويكمل تجهيز اللي بعده */
  at(time) {
    this.goal = this.index(time);
    this._tidy();
    this._pump();
    const f = this.have.get(this.goal);
    return f ? { img: f, key: this.goal, exact: true } : this.late && { img: this.late[1], key: this.late[0], exact: false };
  }
  /** اللقطة نفسها بالضبط، للتصدير */
  async exact(time) {
    const i = (this.goal = this.index(time)), since = performance.now();
    this._tidy();
    while (!this.have.has(i)) {
      if (performance.now() - since > 12000) this.broken ??= Error("المفكّك علّق");
      if (this.broken) throw this.broken;
      this._pump();
      await new Promise((r) => { this.waits.push(r); setTimeout(r, 400); });
    }
    return { img: this.have.get(i), key: i, exact: true };
  }
  _tidy() { for (const [i, f] of this.have) if (i < this.goal || i > this.goal + 30) { this.have.delete(i); this._late(i, f); } }
  /** آخر لقطة وصلت قبل المطلوبة: نعرضها لين توصل المطلوبة، عشان الصورة ما تعلّق */
  _late(i, f) { if (i > this.goal || (this.late && this.late[0] > i && this.late[0] <= this.goal)) return f.close(); this.late?.[1].close(); this.late = [i, f]; }
  _start(k) {
    this.gen++;
    const gen = this.gen;
    if (!this.dec || this.dec.state === "closed") this.dec = new VideoDecoder({
      output: (f) => this._out(f),
      error: (e) => { this.dec = null; this.next = -1; if (++this.fails > 3) this.broken = e; this._wake(); },
    }); else this.dec.reset();
    this.dec.configure({ ...this.t.config, optimizeForLatency: false, ...(flags.has("soft") && { hardwareAcceleration: "prefer-software" }) });
    for (const f of this.have.values()) f.close();
    this.have.clear();
    this.next = this.key = k; this.inside = 0; this.ended = false;
    return gen;
  }
  _out(f) {
    const i = this.byStamp.get(f.timestamp);
    this.inside--;
    this.fails = 0;
    if (i === undefined) f.close();
    else if (i >= this.goal && i <= this.goal + 30) { this.have.get(i)?.close(); this.have.set(i, f); }
    else this._late(i, f);
    if (i >= this.target) this.target = -1;
    this._wake();
    this._pump();
  }
  _wake() { const w = this.waits; this.waits = []; for (const r of w) r(); }
  async _pump() {
    if (this.pumping || this.broken || this.closed) return;
    this.pumping = true;
    try {
      while (!this.closed) {
        const g = this.goal, d = this.order[g];
        let k = d;
        while (k > 0 && !this.t.key[k]) k--;
        const got = this.have.has(g), coming = this.next > d && this.inside > 0 && !this.ended;
        if (!got && (this.next < 0 || k > this.next || (this.next > d && !coming) || d < this.key)) {
          // أثناء السحب السريع نخلي اللقطة المطلوبة توصل قبل ما نقفز من جديد
          if (this.target >= 0 && this.dec && performance.now() - this.since < 250) break;
          this._start(k); this.target = g; this.since = performance.now();
        }
        if (this.next >= this.t.n) {
          if (!this.ended) { this.ended = true; const gen = this.gen; this.dec.flush().then(() => { if (gen === this.gen) { this.inside = 0; this._wake(); } }, () => {}); }
          break;
        }
        if (got ? this.have.size + this.inside >= this.ahead : this.inside >= 24) break;
        const i = this.next, gen = this.gen;
        // لقطات تعتمد على المجموعة اللي قبل: ما تنفك إذا بدينا من هنا
        if (i > this.key && this.key > 0 && this.t.pts[i] < this.t.pts[this.key] && !this.passed) { this.next++; continue; }
        const data = await this.rd.get(this.t.off[i], this.t.size[i]);
        if (gen !== this.gen || this.closed || !this.dec) continue;
        this.dec.decode(new EncodedVideoChunk({ type: this.t.key[i] ? "key" : "delta", timestamp: this.stamp[i], data }));
        this.inside++; this.next++;
      }
    } catch (e) { this.next = -1; this.dec = null; if (++this.fails > 3) this.broken = e; this._wake(); }
    this.pumping = false;
  }
  close() {
    this.closed = true;
    if (this.dec && this.dec.state !== "closed") this.dec.close();
    for (const f of this.have.values()) f.close();
    this.have.clear(); this.late?.[1].close(); this.late = null;
  }
}

/** احتياط: ملف ما يقدر يفكه WebCodecs نعرضه بعنصر فيديو عادي. أبطأ في التصدير. */
export class Player {
  constructor(m) {
    const v = (this.v = document.createElement("video"));
    Object.assign(v, { muted: true, playsInline: true, preload: "auto", src: m.url ??= URL.createObjectURL(m.file) });
    this.n = 0; this.dur = m.dur;
    v.play().then(() => v.pause(), () => {});
  }
  at(time, playing, speed = 1) {
    const v = this.v, far = Math.abs(v.currentTime - time);
    if (playing) {
      if (v.playbackRate !== speed) v.playbackRate = speed;
      if (far > 0.25) v.currentTime = time;
      if (v.paused) v.play().catch(() => {});
    } else { if (!v.paused) v.pause(); if (far > 0.001 && !v.seeking) v.currentTime = time; }
    return v.readyState >= 2 ? { img: v, key: ++this.n, exact: !v.seeking && (playing || far < 0.02) } : null;
  }
  async exact(time) {
    const v = this.v;
    v.pause();
    time = Math.min(time, Math.max(0, this.dur - 0.05));
    if (Math.abs(v.currentTime - time) > 0.0005 || v.readyState < 2) await new Promise((r) => {
      const done = () => { clearTimeout(late); v.removeEventListener("seeked", done); r(); }, late = setTimeout(done, 3000);
      v.addEventListener("seeked", done);
      v.currentTime = time;
    });
    return { img: v, key: ++this.n, exact: true };
  }
  close() { this.v.pause(); this.v.removeAttribute("src"); this.v.load(); }
}
export const open_video = (m) => (m.track && !m.plain ? new Frames(m.track, m.file) : new Player(m));

// ---------- الصوت ----------
const decode = (buf) => new OfflineAudioContext(2, 1, RATE).decodeAudioData(buf);

/** صوت ملف واحد. AAC داخل MP4 ينفك 10 ثواني 10 ثواني، وغيره ينفك مرة وحدة */
export class Sound {
  constructor(file, track) { this.file = file; this.t = track?.asc ? track : null; this.rd = this.t && new Reader(file, 1 << 20); this.blocks = new Map(); }
  async _whole() {
    if (this.file.size > 4e8) throw Error("كبير");  // ينفك كله في الذاكرة، والجوال ما يتحمل
    const b = await decode(await this.file.arrayBuffer());
    this.dur = b.duration;
    return [b.getChannelData(0), b.numberOfChannels > 1 ? b.getChannelData(1) : b.getChannelData(0)];
  }
  async _block(k) {
    const t = this.t, a = k * BLOCK, find = (x) => { let lo = 0, hi = t.n; while (lo < hi) { const m = (lo + hi) >> 1; if (t.pts[m] < x) lo = m + 1; else hi = m; } return lo; };
    const i0 = Math.max(0, find(a) - 5), i1 = Math.min(t.n, find(a + BLOCK) + 3), out = [new Float32Array(BLOCK * RATE), new Float32Array(BLOCK * RATE)];
    if (i1 <= i0) return out;
    const b = await decode(await adts(t, this.rd, i0, i1));
    const end = i1 < t.n ? t.pts[i1] : t.pts[i1 - 1] + (t.pts[i1 - 1] - t.pts[Math.max(0, i1 - 2)]);
    const cut = Math.max(0, Math.round((end - t.pts[i0]) * RATE) - b.length);  // بعض المتصفحات تقص البداية
    const from = Math.round((a - t.pts[i0]) * RATE) - (cut > 200 ? cut : 0);
    out.forEach((o, c) => {
      const s = b.getChannelData(Math.min(c, b.numberOfChannels - 1)), s0 = Math.max(0, from), o0 = Math.max(0, -from);
      if (s0 < s.length) o.set(s.subarray(s0, Math.min(s.length, s0 + o.length - o0)), o0);
    });
    return out;
  }
  _get(k) {
    let b = this.blocks.get(k);
    if (b) this.blocks.delete(k); else b = this.t ? this._block(k) : k === 0 ? this._whole() : null;
    this.blocks.set(k, b);
    if (this.t && this.blocks.size > 6) this.blocks.delete(this.blocks.keys().next().value);
    return b;
  }
  /** n عينة من عينة رقم s0، وبرا الملف سكوت */
  async read(s0, n) {
    const out = [new Float32Array(n), new Float32Array(n)];
    const put = (src, at) => src.forEach((s, c) => {
      const a = Math.max(s0, at), b = Math.min(s0 + n, at + s.length);
      if (b > a) out[c].set(s.subarray(a - at, b - at), a - s0);
    });
    const L = BLOCK * RATE;
    if (this.t) try {
      for (let k = Math.max(0, Math.floor(s0 / L)); k * L < s0 + n && k * BLOCK <= this.t.dur; k++) { put(await this._get(k), k * L); this.fine = true; }
      return out;
    } catch (e) {
      if (this.fine) throw e;
      console.warn("صوت بالقطعة", e);  // المتصفح ما يفك القطع: نفك الملف كله
      this.t = null; this.blocks.clear();
    }
    put(await this._get(0), 0);
    return out;
  }
}

/** مستوى الصوت كل 20 جزء من الألف: env بالديسبل (بدون الأزيز تحت 120 هرتز)، و peak لرسم الموجة */
async function levels(m, tick) {
  const n = Math.max(1, Math.ceil(m.dur / WIN)), W = WIN * RATE, all = { env: new Float32Array(n).fill(-90), peak: new Uint8Array(n) };
  m.env = all.env; m.peak = all.peak;
  let x1 = 0, y1 = 0;
  for (let i = 0; i < n; ) {
    const k = Math.min(n - i, (BLOCK * RATE) / W), [l, r] = await m.sound.read(i * W, k * W);
    for (let j = 0; j < k; j++, i++) {
      let s = 0, p = 0;
      for (let q = j * W; q < (j + 1) * W; q += 2) {
        const x = (l[q] + r[q]) * 0.5, y = 0.9691 * (y1 + x - x1);  // تمرير عالي 120 هرتز عند 24 ألف
        x1 = x; y1 = y; s += y * y;
        const a = x < 0 ? -x : x; if (a > p) p = a;
      }
      all.env[i] = 10 * Math.log10((s * 2) / W + 1e-9);
      all.peak[i] = Math.min(255, p * 255);
    }
    tick();
  }
}

// ---------- الاستيراد ----------
const EXT = { video: /\.(mp4|mov|m4v|webm|mkv|3gp|avi)$/i, audio: /\.(mp3|wav|m4a|aac|ogg|opus|flac|caf|aif+)$/i, image: /\.(jpe?g|png|webp|gif|heic|heif|bmp|avif)$/i };
export const type_of = (f) => ["video", "audio", "image"].find((k) => f.type?.startsWith(k) || EXT[k].test(f.name ?? "")) ?? "";

const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
/** يرسم لقطة على لوحة مع لفّها حسب زاوية التصوير */
export function paint(img, turn, w, h) {
  const c = canvas(w, h), x = c.getContext("2d"), side = turn % 2;
  x.translate(w / 2, h / 2); x.rotate((turn * Math.PI) / 2);
  x.drawImage(img, side ? -h / 2 : -w / 2, side ? -w / 2 : -h / 2, side ? h : w, side ? w : h);
  return c;
}

/** فحص سريع. يرجع معلومات الملف أو null إذا ما ينفتح */
export async function probe(path, file, name = file.name) {
  const m = { path, name, type: type_of(file), file, w: 0, h: 0, dur: 0, fps: 30, turn: 0, audio: false };
  if (m.type === "image") {
    const url = URL.createObjectURL(file), im = new Image();
    im.src = url;
    try { await im.decode(); } catch { return null; } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
    const k = Math.min(1, 2560 / Math.max(im.naturalWidth, im.naturalHeight));  // صور الجوال ضخمة، وهذي تكفي 4K
    m.w = Math.max(1, Math.round(im.naturalWidth * k)); m.h = Math.max(1, Math.round(im.naturalHeight * k));
    m.alpha = /png|webp|gif/i.test(file.type + file.name);
    // نحفظها صورة مضغوطة مو لوحة: الآيفون يحدد مجموع اللوحات بـ 384 ميقا، يعني 20 صورة بس
    const c = canvas(m.w, m.h);
    c.getContext("2d").drawImage(im, 0, 0, m.w, m.h);
    m.img = new Image();
    m.img.src = URL.createObjectURL(await new Promise((r) => c.toBlob(r, m.alpha ? "image/png" : "image/jpeg", 0.95)));
    c.width = 0;
    await m.img.decode();
    return m;
  }
  const d = await demux(file).catch(() => null);
  if (m.type !== "audio" && d?.video) {
    const v = d.video, side = v.turn % 2;
    Object.assign(m, { type: "video", track: v, w: side ? v.h : v.w, h: side ? v.w : v.h, dur: d.dur, fps: Math.min(120, v.n / Math.max(v.dur, 0.01)), turn: v.turn });
    if (!globalThis.VideoDecoder || flags.has("video") || !(await VideoDecoder.isConfigSupported(v.config).catch(() => ({}))).supported) m.plain = true;
  } else if (m.type !== "audio" && !d) m.plain = true;
  if (m.plain) {
    const v = document.createElement("video");
    Object.assign(v, { muted: true, playsInline: true, preload: "metadata", src: (m.url = URL.createObjectURL(file)) });
    const ok = await new Promise((r) => { v.onloadedmetadata = () => r(true); v.onerror = () => r(false); setTimeout(r, 8000, false); });
    if (!ok || !v.videoWidth) { URL.revokeObjectURL(m.url); return null; }
    Object.assign(m, { type: "video", w: v.videoWidth, h: v.videoHeight, dur: v.duration, turn: 0 });
  }
  m.sound = new Sound(file, d?.audio);
  if (d?.audio?.asc) { m.audio = true; if (m.type === "audio" || !d.video) { m.type = "audio"; m.dur = d.audio.dur; } }
  else {
    try { await m.sound._get(0); m.audio = true; if (m.type === "audio") m.dur = m.sound.dur; }
    catch { if (m.type !== "video") return null; }
  }
  return m;
}

/** ارتفاع صور التايم لاين: شاشات الجوال حادة، والعرض محدود عشان لوحة الآيفون */
export const STRIP = 108;
/** التجهيز البطيء في الخلفية: صور التايم لاين وموجة الصوت */
export async function prepare(m, tick) {
  if (m.type === "video") await strip(m, tick).catch((e) => console.warn("strip", e));
  if (m.type === "image") { const k = STRIP / m.h; m.strip = paint(m.img, 0, Math.max(8, Math.round(m.w * k)), STRIP); m.strip_n = 1; m.strip_w = m.strip.width; tick(); }
  if (m.audio) await levels(m, tick).catch((e) => { console.warn("levels", e); m.audio = false; });
  tick();
}

async function strip(m, tick) {
  const h = STRIP, w = Math.max(30, Math.min(256, Math.round((m.w / m.h) * h))), n = Math.max(1, Math.min(60, Math.floor(8192 / w), Math.ceil(m.dur / 0.5)));
  const c = canvas(w * n, h), x = c.getContext("2d");
  const put = (i, img, turn) => x.drawImage(paint(img, turn, w, h), i * w, 0);
  if (m.plain) {
    const p = new Player(m);
    for (let i = 0; i < Math.min(n, 12); i++) { const f = await p.exact(((i + 0.5) / Math.min(n, 12)) * m.dur); put(i, f.img, 0); }
    m.strip_n = Math.min(n, 12); p.close();
  } else {
    // اللقطات المفتاحية بس: كل وحدة تنفك لحالها بسرعة
    const t = m.track, rd = new Reader(m.file, 1 << 18), keys = [];
    for (let i = 0; i < t.n; i++) if (t.key[i]) keys.push(i);
    let out = null, fail = null, last = -1, pic = null;
    const dec = new VideoDecoder({ output: (f) => { out?.close(); out = f; }, error: (e) => { fail = e; } });
    dec.configure(t.config);
    for (let i = 0; i < n && !fail; i++) {
      const at = ((i + 0.5) / n) * m.dur;
      let k = keys[0];
      for (const q of keys) if (t.pts[q] <= at) k = q; else break;
      if (k !== last) {
        dec.decode(new EncodedVideoChunk({ type: "key", timestamp: i, data: await rd.get(t.off[k], t.size[k]) }));
        await dec.flush();
        if (out) { pic = paint(out, t.turn, w, h); out.close(); out = null; }
        last = k;
      }
      if (pic) x.drawImage(pic, i * w, 0);
      if (i % 8 === 7) { m.strip = c; m.strip_n = n; m.strip_w = w; tick(); }
    }
    if (dec.state !== "closed") dec.close();
    if (fail) throw fail;
    m.strip_n = n;
  }
  m.strip = c; m.strip_w = w;
  tick();
}
