// تصدير MP4 (H.264 + AAC) على الجوال نفسه، بدون سيرفر وبدون علامة مائية
import { P } from "./project.js";
import { Mixer } from "./mix.js";
import { Muxer, demux, adts, Reader } from "./mp4.js";
import { all_fonts } from "./text.js";
import { RATE } from "./dsp.js";

const COLORS = { bt709: 1, bt470bg: 5, smpte170m: 6, "iec61966-2-1": 13, rgb: 0, bt2020: 9, "bt2020-ncl": 9, smpte432: 12 };
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
export const out_size = (short) => { const k = short / Math.min(P.size.x, P.size.y), e = (v) => Math.round((v * k) / 2) * 2; return [e(P.size.x), e(P.size.y)]; };
export const bitrate = (short, fps) => ({ 720: 6e6, 1080: 12e6, 2160: 42e6 })[short] * (fps > 40 ? 1.5 : 1);

/** إعدادات يقبلها معالج هذا الجوال، أو null */
export async function video_config(short, fps) {
  const [width, height] = out_size(short), level = { 720: ["1f", "20"], 1080: ["28", "2a"], 2160: ["33", "34"] }[short][fps > 40 ? 1 : 0];
  for (const profile of ["6400", "4d00", "42e0"]) {
    const c = { codec: "avc1." + profile + level, width, height, bitrate: bitrate(short, fps), framerate: fps, latencyMode: "quality", avc: { format: "avc" } };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) return c; } catch {}
  }
  return null;
}
const AAC = { codec: "mp4a.40.2", sampleRate: RATE, numberOfChannels: 2, bitrate: 192000 };
const can_encode = async () => { try { return !new URLSearchParams(location.search).has("rec") && (await AudioEncoder.isConfigSupported(AAC)).supported; } catch { return false; } };

/** مرمّز AAC. packets تتعبى أول بأول */
class Aac {
  packets = []; at = 0;
  constructor() {
    this.enc = new AudioEncoder({
      output: (c, meta) => { if (meta?.decoderConfig?.description) { const d = meta.decoderConfig.description; this.asc = new Uint8Array(d.buffer ?? d, d.byteOffset ?? 0, d.byteLength).slice(); } const data = new Uint8Array(c.byteLength); c.copyTo(data); this.packets.push({ data, dur: 1024 }); },
      error: (e) => { this.fail = e; },
    });
    this.enc.configure(AAC);
  }
  push([l, r]) {
    const data = new Float32Array(l.length * 2);
    data.set(l); data.set(r, l.length);
    const d = new AudioData({ format: "f32-planar", sampleRate: RATE, numberOfFrames: l.length, numberOfChannels: 2, timestamp: Math.round((this.at / RATE) * 1e6), data });
    this.at += l.length;
    this.enc.encode(d); d.close();
  }
  take() { if (this.fail) throw this.fail; const p = this.packets; this.packets = []; return p; }
}
const ASC = Uint8Array.of(0x11, 0x90);  // AAC-LC 48000 ستيريو

/** كم عينة سكوت يحطها المرمّز في البداية. تختلف من جهاز لجهاز، فنقيسها بطقّة عشان الصوت ما يتأخر عن الصورة */
async function priming() {
  try {
    const a = new Aac(), x = new Float32Array(1024 * 16), at = 7000;
    for (let i = 0; i < 24; i++) x[at + i] = (i % 2 ? -0.8 : 0.8) * (1 - i / 24);
    a.push([x, x.slice()]);
    await a.enc.flush(); a.enc.close();
    const ps = a.packets, t = { n: ps.length, asc: a.asc ?? ASC, size: ps.map((p) => p.data.length), off: [] };
    let o = 0; for (const p of ps) { t.off.push(o); o += p.data.length; }
    const b = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await adts(t, new Reader(new Blob(ps.map((p) => p.data))), 0, t.n)), d = b.getChannelData(0);
    let top = 0; for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > Math.abs(d[top])) top = i;
    const skip = top + Math.max(0, t.n * 1024 - b.length) - at;
    return skip >= 0 && skip < 4000 ? skip : 2112;
  } catch { return 2112; }
}

/** احتياط للآيفون القديم (قبل iOS 26): ما فيه مرمّز صوت، فنسجّل المزيج بمسجّل المتصفح بسرعته العادية */
async function record(ctx, total, signal, tell) {
  await ctx.resume();
  const to = ctx.createMediaStreamDestination(), kind = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4"].find((k) => MediaRecorder.isTypeSupported(k)), rec = new MediaRecorder(to.stream, { mimeType: kind, audioBitsPerSecond: 192000 }), parts = [], mix = new Mixer(0), n = RATE / 2;
  rec.ondataavailable = (e) => parts.push(e.data);
  const done = new Promise((r) => { rec.onstop = r; });
  rec.start(1000);
  const play = (l, r, t) => { const b = ctx.createBuffer(2, l.length, RATE), s = ctx.createBufferSource(); b.copyToChannel(l, 0); b.copyToChannel(r, 1); s.buffer = b; s.connect(to); s.start(t); };
  const t0 = ctx.currentTime + 0.4, mark = new Float32Array(480).map((_, i) => 0.9 * Math.sin(i * 0.4));
  play(mark, mark, t0);
  for (let k = 0; k * 0.5 < total; k++) {
    const [l, r] = await mix.next(n);
    while (t0 + 0.25 + k * 0.5 - ctx.currentTime > 1.5) { if (signal.aborted) { rec.stop(); throw Error("cancel"); } await nap(100); }
    play(l, r, t0 + 0.25 + k * 0.5);
    tell(Math.min(1, (k * 0.5) / total));
  }
  while (ctx.currentTime < t0 + total + 0.7) await nap(100);
  rec.stop(); await done;
  const blob = new Blob(parts), t = (await demux(blob)).audio, rd = new Reader(blob), i1 = Math.min(t.n, 120);
  const b = await new OfflineAudioContext(1, 1, t.rate).decodeAudioData(await adts(t, rd, 0, i1)), d = b.getChannelData(0), cut = Math.max(0, i1 * 1024 - Math.round(b.duration * t.rate));
  let i = 0; while (i < d.length && Math.abs(d[i]) < 0.3) i++;  // أول المارك
  const start = i - 2 + (cut > 200 ? cut : 0) + Math.round(0.25 * t.rate), p0 = Math.max(0, Math.floor(start / 1024) - 2), list = [];
  for (let p = p0; p < Math.min(t.n, p0 + Math.ceil((total * t.rate) / 1024) + 4); p++) list.push({ data: (await rd.get(t.off[p], t.size[p])).slice(), dur: 1024 });
  return { list, asc: t.asc, rate: t.rate, ch: t.ch, skip: start - p0 * 1024 };
}

/** يرسم كل لقطة ويرمّزها. o: {short, fps, ctx, signal, tell(نسبة)} */
export async function render(stage, o) {
  const { short, fps, signal } = o, cfg = await video_config(short, fps);
  if (!cfg) throw Error("unsupported");
  await all_fonts();
  const total = P.duration(), n = Math.max(1, Math.round(total * fps)), mux = new Muxer(), was = P.fps, view = { ...stage.view };
  let fail = null, vq = [], conf = null, lock = null, sent = 0;
  const enc = new VideoEncoder({
    output: (c, meta) => { if (meta?.decoderConfig?.description) conf = meta.decoderConfig; const data = new Uint8Array(c.byteLength); c.copyTo(data); vq.push({ data, dur: 1000, key: c.type === "key", at: Math.round((c.timestamp * fps) / 1e6) }); },
    error: (e) => { fail = e; },
  });
  try { lock = await navigator.wakeLock.request("screen"); } catch {}
  const native = await can_encode(), aac = native ? new Aac() : null, mix = native ? new Mixer(0) : null;
  let heard = 0;
  const slow = native ? null : record(o.ctx, total, signal, (p) => { heard = p; }), skip = native ? await priming() : 0;
  slow?.catch(() => {});
  const save = () => {
    if (vq.length && !mux.tracks.video) {
      const d = conf.description, k = conf.colorSpace ?? {};
      mux.open("video", { kind: "vide", scale: fps * 1000, dur: n / fps, w: cfg.width, h: cfg.height, config: new Uint8Array(d.buffer ?? d, d.byteOffset ?? 0, d.byteLength).slice(), color: [COLORS[k.primaries] ?? 1, COLORS[k.transfer] ?? 1, COLORS[k.matrix] ?? 1], full: !!k.fullRange });
    }
    if (vq.length) mux.add("video", vq.map((s) => ({ ...s, cto: (s.at - sent++) * 1000 })));
    vq = [];
    if (aac?.packets.length) {
      const p = aac.take().slice(0, Math.ceil(((n / fps) * RATE + skip) / 1024) - (mux.tracks.audio?.samples.length ?? 0));  // بدون ذيل سكوت بعد نهاية الفيديو
      if (!mux.tracks.audio) mux.open("audio", { kind: "soun", scale: RATE, dur: n / fps, rate: RATE, ch: 2, bps: AAC.bitrate, config: aac.asc ?? ASC, skip });
      mux.add("audio", p);
    }
  };
  try {
    enc.configure(cfg);
    P.fps = fps;
    stage.solo = -1;
    stage.resize(cfg.width, cfg.height);
    for (let i = 0; i < n; i++) {
      if (signal.aborted) throw Error("cancel");
      if (fail) throw fail;
      if (!stage.gl) throw Error("lost");
      await stage.exact(i / fps + 0.00001);
      const f = new VideoFrame(stage.canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      enc.encode(f, { keyFrame: i % (fps * 2) === 0 });
      f.close();
      while (enc.encodeQueueSize > 4 && !fail) await nap(2);
      if (aac && aac.at / RATE < (i + 1) / fps + 0.5 && aac.at < total * RATE) aac.push(await mix.next(RATE / 2));
      if (i % fps === 0) { save(); await nap(0); }
      o.tell(native ? (i + 1) / n : Math.min((i + 1) / n, Math.max(heard, 0.01)), i);
    }
    await enc.flush();
    if (aac) { aac.push([new Float32Array(4096), new Float32Array(4096)]); await aac.enc.flush(); }
    if (fail) throw fail;
    save();
    if (slow) {
      const wait = setInterval(() => o.tell(heard, n), 200);
      const s = await slow.finally(() => clearInterval(wait));
      mux.open("audio", { kind: "soun", scale: s.rate, dur: n / fps, rate: s.rate, ch: s.ch, bps: AAC.bitrate, config: s.asc, skip: s.skip });
      mux.add("audio", s.list);
    }
    const v = mux.tracks.video, low = Math.min(...v.samples.map((s) => s.cto));
    if (low < 0) { for (const s of v.samples) s.cto -= low; v.skip = -low; }
    return mux.finish();
  } finally {
    P.fps = was;
    for (const e of [enc, aac?.enc]) if (e && e.state !== "closed") e.close();
    lock?.release().catch(() => {});
    stage.resize(view.x, view.y);
  }
}
