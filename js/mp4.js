// قراءة وكتابة MP4 و MOV بدون أي مكتبة. القراءة من Blob بالقطعة، فالملفات الكبيرة ما تنحط كلها بالذاكرة.
const text = (v, o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
const hex = (n, w = 2) => n.toString(16).padStart(w, "0");

function* kids(v, s, e) {
  while (s + 8 <= e) {
    let size = v.getUint32(s), head = 8;
    if (size === 1) { size = Number(v.getBigUint64(s + 8)); head = 16; } else if (size === 0) size = e - s;
    if (size < head || s + size > e) return;
    yield { type: text(v, s + 4), s: s + head, e: s + size, at: s };
    s += size;
  }
}
const kid = (v, b, ...path) => {
  for (const t of path) { let hit; for (const k of kids(v, b.s, b.e)) if (k.type === t) { hit = k; break; } if (!hit) return; b = hit; }
  return b;
};
const bytes = (v, b) => new Uint8Array(v.buffer, v.byteOffset + b.s, b.e - b.s);

/** نص الترميز اللي يفهمه المتصفح */
function codec(type, b) {
  if (type === "avc1" || type === "avc3") return `${type}.${hex(b[1])}${hex(b[2])}${hex(b[3])}`;
  const two = (n) => String(n).padStart(2, "0");
  if (type === "av01") return `av01.${b[1] >> 5}.${two(b[1] & 31)}${b[2] >> 7 ? "H" : "M"}.${b[2] & 64 ? "10" : "08"}`;
  if (type === "vp09") return `vp09.${two(b[4])}.${two(b[5])}.${two(b[6] >> 4)}`;
  let compat = 0;
  for (let i = 0; i < 32; i++) if (b[2 + (i >> 3)] & (128 >> (i & 7))) compat += 2 ** i;
  let limits = [...b.slice(6, 12)];
  while (limits.length && !limits.at(-1)) limits.pop();
  return [`${type === "hev1" ? "hev1" : "hvc1"}.${["", "A", "B", "C"][b[1] >> 6]}${b[1] & 31}`, compat.toString(16), (b[1] & 32 ? "H" : "L") + b[12], ...limits.map((x) => x.toString(16))].join(".").toUpperCase().replace(/^(HVC1|HEV1)/, (x) => x.toLowerCase());
}

/** إعدادات AAC من داخل esds: نمشي على الأوصاف لين الوسم 5 */
function asc(v, b) {
  let o = b.s + 4;
  const tag = () => { const t = v.getUint8(o++); let n = 0, x; do { x = v.getUint8(o++); n = (n << 7) | (x & 127); } while (x & 128); return [t, n]; };
  let [t] = tag();
  if (t === 3) { const f = v.getUint8(o + 2); o += 3 + (f & 128 ? 2 : 0) + (f & 64 ? v.getUint8(o + 3) + 1 : 0) + (f & 32 ? 2 : 0); [t] = tag(); }
  const kind = v.getUint8(o);
  o += 13;
  const [t5, n] = tag();
  return { kind, data: t5 === 5 ? new Uint8Array(v.buffer.slice(v.byteOffset + o, v.byteOffset + o + n)) : null };
}

function table(v, b, step, at = 8) {  // جدول ثابت الخانات: عدده ثم صفوفه
  const n = v.getUint32(b.s + at - 4), out = [];
  for (let i = 0; i < n; i++) out.push(b.s + at + i * step);
  return out;
}

function track(v, trak, scale) {
  const hd = kid(v, trak, "tkhd"), md = kid(v, trak, "mdia", "mdhd"), stbl = kid(v, trak, "mdia", "minf", "stbl");
  const h = kid(v, trak, "mdia", "hdlr"), sd = stbl && kid(v, stbl, "stsd");
  if (!hd || !md || !h || !sd) return;
  const kind = text(v, h.s + 8), v1 = v.getUint8(hd.s) === 1, m = hd.s + (v1 ? 52 : 40);
  if (kind !== "vide" && kind !== "soun") return;
  const t = { kind, id: v.getUint32(hd.s + (v1 ? 20 : 12)), scale: v.getUint32(md.s + (v.getUint8(md.s) === 1 ? 20 : 12)) };
  t.turn = (Math.round(Math.atan2(v.getInt32(m + 4), v.getInt32(m)) / (Math.PI / 2)) + 4) % 4;
  const en = kids(v, sd.s + 8, sd.e).next().value;
  if (!en) return;
  t.type = en.type;
  if (kind === "vide") {
    t.w = v.getUint16(en.s + 24); t.h = v.getUint16(en.s + 26);
    const inner = { s: en.s + 78, e: en.e }, c = ["avcC", "hvcC", "av1C", "vpcC"].map((x) => kid(v, inner, x)).find(Boolean);
    if (c) { const d = bytes(v, c).slice(); t.config = { codec: codec({ dvh1: "hvc1", dvhe: "hev1" }[en.type] ?? en.type, d), codedWidth: t.w, codedHeight: t.h, ...(/^(avc1|hvc1|hev1|av01)/.test(codec(en.type, d)) && { description: d }) }; }
  } else {
    const ver = v.getUint16(en.s + 8);
    t.ch = v.getUint16(en.s + 16); t.rate = v.getUint32(en.s + 24) >>> 16;
    const inner = { s: en.s + 28 + (ver === 1 ? 16 : ver === 2 ? 36 : 0), e: en.e }, es = kid(v, inner, "esds") ?? kid(v, inner, "wave", "esds");
    if (es) { const a = asc(v, es); if (a.data && a.kind === 0x40) t.asc = a.data; }
  }
  // قائمة القص: مقاطع الآيفون المقصوصة من الألبوم تبدأ من نص الملف
  t.from = 0; t.delay = 0; t.span = 0;
  const el = kid(v, trak, "edts", "elst");
  if (el) {
    const big = v.getUint8(el.s) === 1;
    for (const o of table(v, el, big ? 20 : 12)) {
      const d = big ? Number(v.getBigUint64(o)) : v.getUint32(o), at = big ? Number(v.getBigInt64(o + 8)) : v.getInt32(o + 4);
      if (at < 0) t.delay += d / scale; else { t.from = at; t.span = d / scale; break; }
    }
  }
  const n = (b) => (b ? v.getUint32(b.s + 4) : 0);
  const sz = kid(v, stbl, "stsz"), count = sz ? v.getUint32(sz.s + 8) : 0, all = sz ? v.getUint32(sz.s + 4) : 0;
  t.rows = [];  // [مكانها، حجمها، dts، فرق العرض، مفتاحية]
  if (all && all <= 64 && kind === "soun") { t.raw = true; return t; }  // صوت غير مضغوط: ملايين العينات، يفكه المتصفح
  if (count) {
    const size = (i) => all || v.getUint32(sz.s + 12 + i * 4);
    const co = kid(v, stbl, "stco") ?? kid(v, stbl, "co64"), wide = co.type === "co64", chunks = n(co);
    const sc = table(v, kid(v, stbl, "stsc"), 12).map((o) => [v.getUint32(o) - 1, v.getUint32(o + 4)]);
    let i = 0, k = 0;
    for (let c = 0; c < chunks && i < count; c++) {
      if (k + 1 < sc.length && sc[k + 1][0] <= c) k++;
      let o = wide ? Number(v.getBigUint64(co.s + 8 + c * 8)) : v.getUint32(co.s + 8 + c * 4);
      for (let j = 0; j < sc[k][1] && i < count; j++, i++) { const s = size(i); t.rows.push([o, s, 0, 0, true]); o += s; }
    }
    let d = 0; i = 0;
    for (const o of table(v, kid(v, stbl, "stts"), 8)) for (let j = v.getUint32(o), x = v.getUint32(o + 4); j-- && i < t.rows.length; i++) { t.rows[i][2] = d; d += x; }
    t.end = d; i = 0;
    const ct = kid(v, stbl, "ctts");
    if (ct) for (const o of table(v, ct, 8)) for (let j = v.getUint32(o), x = v.getInt32(o + 4); j-- && i < t.rows.length; i++) t.rows[i][3] = x;
    const ss = kid(v, stbl, "stss");
    if (ss) { for (const r of t.rows) r[4] = false; for (const o of table(v, ss, 4)) { const r = t.rows[v.getUint32(o) - 1]; if (r) r[4] = true; } }
  }
  return t;
}

/** الملفات المقطّعة (تسجيل المتصفح وبعض التنزيلات): العينات موزعة على صناديق moof */
function fragment(v, base, tracks, defs) {
  for (const f of kids(v, 0, v.byteLength)) if (f.type === "traf") {
    const th = kid(v, f, "tfhd"), flags = v.getUint32(th.s) & 0xffffff, id = v.getUint32(th.s + 4), t = tracks.find((x) => x.id === id);
    if (!t) continue;
    let o = th.s + 8, at = base, [dd, ds, df] = defs[id] ?? [0, 0, 0];
    if (flags & 1) { at = Number(v.getBigUint64(o)); o += 8; }
    if (flags & 2) o += 4;
    if (flags & 8) { dd = v.getUint32(o); o += 4; }
    if (flags & 16) { ds = v.getUint32(o); o += 4; }
    if (flags & 32) df = v.getUint32(o);
    const td = kid(v, f, "tfdt");
    let time = td ? (v.getUint8(td.s) ? Number(v.getBigUint64(td.s + 4)) : v.getUint32(td.s + 4)) : t.end ?? 0, pos = at;
    for (const r of kids(v, f.s, f.e)) if (r.type === "trun") {
      const fl = v.getUint32(r.s) & 0xffffff, n = v.getUint32(r.s + 4);
      let p = r.s + 8, first;
      if (fl & 1) { pos = at + v.getInt32(p); p += 4; }
      if (fl & 4) { first = v.getUint32(p); p += 4; }
      for (let i = 0; i < n; i++) {
        let d = dd, s = ds, g = i === 0 && first !== undefined ? first : df, c = 0;
        if (fl & 256) { d = v.getUint32(p); p += 4; }
        if (fl & 512) { s = v.getUint32(p); p += 4; }
        if (fl & 1024) { g = v.getUint32(p); p += 4; }
        if (fl & 2048) { c = v.getInt32(p); p += 4; }
        t.rows.push([pos, s, time, c, !(g & 0x10000)]);
        pos += s; time += d;
      }
    }
    t.end = time;
  }
}

/** يفك فهرس الملف. يرجع {dur, video, audio} أو null إذا مو MP4/MOV */
export async function demux(blob) {
  const at = async (a, b) => new DataView(await blob.slice(a, b).arrayBuffer());
  let tracks, defs = {}, pos = 0, scale = 1;
  while (pos + 8 <= blob.size) {
    const h = await at(pos, Math.min(pos + 16, blob.size)), type = text(h, 4);
    let size = h.getUint32(0), head = 8;
    if (size === 1 && h.byteLength >= 16) { size = Number(h.getBigUint64(8)); head = 16; } else if (size === 0) size = blob.size - pos;
    if (size < head || !/^[\w ©-]{4}$/.test(type)) break;
    if (type === "moov") {
      const v = await at(pos + head, pos + size), all = { s: 0, e: v.byteLength }, mv = kid(v, all, "mvhd");
      scale = v.getUint32(mv.s + (v.getUint8(mv.s) === 1 ? 20 : 12));
      tracks = [...kids(v, 0, v.byteLength)].filter((b) => b.type === "trak").map((b) => track(v, b, scale)).filter(Boolean);
      const ex = kid(v, all, "mvex");
      if (ex) for (const b of kids(v, ex.s, ex.e)) if (b.type === "trex") defs[v.getUint32(b.s + 4)] = [v.getUint32(b.s + 12), v.getUint32(b.s + 16), v.getUint32(b.s + 20)];
    } else if (type === "moof" && tracks) fragment(await at(pos + head, pos + size), pos, tracks, defs);
    pos += size;
  }
  if (!tracks) return null;
  const done = (t) => {
    if (!t?.rows.length) return null;
    const n = t.rows.length, o = { ...t, n, off: new Float64Array(n), size: new Uint32Array(n), pts: new Float64Array(n), key: new Uint8Array(n) };
    delete o.rows;
    let end = 0;
    t.rows.forEach(([a, s, d, c, k], i) => {
      o.off[i] = a; o.size[i] = s; o.key[i] = k ? 1 : 0;
      o.pts[i] = (d + c - t.from) / t.scale + t.delay;
      const next = i + 1 < n ? t.rows[i + 1][2] : t.end ?? d;
      end = Math.max(end, o.pts[i] + (next - d) / t.scale);
    });
    o.dur = t.span > 0.05 ? Math.min(end, t.span + t.delay) : end;
    return o;
  };
  const video = done(tracks.find((t) => t.kind === "vide" && t.config && t.rows.length)), sounds = tracks.filter((t) => t.kind === "soun" && (t.rows.length || t.raw)), sound = sounds.find((t) => t.asc) ?? sounds[0], audio = sound?.raw ? { raw: true } : done(sound);
  if (!video && !audio?.dur) return null;
  return { video, audio, dur: video ? video.dur : audio.dur };
}

/** يقرأ من الملف بقطع كبيرة، لأن قراءة كل لقطة لحالها بطيئة على الجوال */
export class Reader {
  constructor(blob, step = 1 << 21) { this.blob = blob; this.step = step; this.have = []; }
  async get(off, size) {
    let c = this.have.find((x) => off >= x.at && off + size <= x.at + x.len);
    if (!c) {
      const len = Math.min(Math.max(this.step, size), this.blob.size - off);
      c = { at: off, len, data: this.blob.slice(off, off + len).arrayBuffer() };
      this.have = [c, ...this.have].slice(0, 3);
    }
    return new Uint8Array(await c.data, off - c.at, size);
  }
}

/** عينات AAC من i0 إلى i1 بترويسة ADTS، صيغة يفكها decodeAudioData في كل المتصفحات */
export async function adts(t, reader, i0, i1) {
  let big = 0;
  for (let i = i0; i < i1; i++) big += t.size[i] + 7;
  const out = new Uint8Array(big), a = t.asc, aot = a[0] >> 3, fi = ((a[0] & 7) << 1) | (a[1] >> 7), ch = (a[1] >> 3) & 15;
  const profile = aot >= 1 && aot <= 4 ? aot - 1 : 1;  // HE-AAC يبدأ بطبقة LC عادية
  let o = 0;
  for (let i = i0; i < i1; i++) {
    const n = t.size[i] + 7;
    out.set([0xff, 0xf1, (profile << 6) | (fi << 2) | (ch >> 2), ((ch & 3) << 6) | (n >> 11), (n >> 3) & 255, ((n & 7) << 5) | 31, 0xfc], o);
    out.set(await reader.get(t.off[i], t.size[i]), o + 7);
    o += n;
  }
  return out.buffer;
}

// ---------- الكتابة ----------
const enc = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const n8 = (...a) => Uint8Array.from(a);
const n16 = (...a) => { const d = new DataView(new ArrayBuffer(a.length * 2)); a.forEach((x, i) => d.setUint16(i * 2, x & 0xffff)); return new Uint8Array(d.buffer); };
const n32 = (...a) => { const d = new DataView(new ArrayBuffer(a.length * 4)); a.forEach((x, i) => d.setInt32(i * 4, x | 0)); return new Uint8Array(d.buffer); };
function box(type, ...parts) {
  const size = parts.reduce((n, p) => n + p.length, 8), out = new Uint8Array(size);
  out.set(n32(size)); out.set(enc(type), 4);
  let o = 8;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const full = (type, flags, ...parts) => box(type, n32(flags), ...parts);
const rows = (list) => { const out = []; for (const x of list) { if (out.length && out.at(-1)[1] === x) out.at(-1)[0]++; else out.push([1, x]); } return out; };
const EYE = n32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

function trak(id, t, offs, movie) {
  const vid = t.kind === "vide", dur = Math.round(t.dur * movie), chunks = t.chunks;
  const entry = vid
    ? box("avc1", new Uint8Array(6), n16(1), new Uint8Array(16), n16(t.w, t.h), n32(0x480000, 0x480000, 0), n16(1), new Uint8Array(32), n16(24, 0xffff), box("avcC", t.config), box("colr", enc("nclx"), n16(...t.color), n8(t.full ? 128 : 0)))
    : box("mp4a", new Uint8Array(6), n16(1), n32(0, 0), n16(t.ch, 16, 0, 0), n32(t.rate * 65536), esds(t));
  const cto = t.samples.some((s) => s.cto) ? [full("ctts", 0x1000000, ...((r) => [n32(r.length), n32(...r.flat())])(rows(t.samples.map((s) => s.cto ?? 0))))] : [];
  return box("trak",
    full("tkhd", 3, n32(0, 0, id, 0, dur, 0, 0), n16(0, 0, vid ? 0 : 0x100, 0), EYE, n32((t.w ?? 0) * 65536, (t.h ?? 0) * 65536)),
    ...(t.skip ? [box("edts", full("elst", 0, n32(1, dur, t.skip, 0x10000)))] : []),
    box("mdia", full("mdhd", 0, n32(0, 0, t.scale, t.samples.reduce((n, s) => n + s.dur, 0)), n16(0x55c4, 0)),
      full("hdlr", 0, n32(0), enc(t.kind), n32(0, 0, 0), enc("Montaji\0")),
      box("minf", vid ? full("vmhd", 1, n16(0, 0, 0, 0)) : full("smhd", 0, n32(0)), box("dinf", full("dref", 0, n32(1), full("url ", 1))),
        box("stbl", full("stsd", 0, n32(1), entry),
          full("stts", 0, ...((r) => [n32(r.length), n32(...r.flat())])(rows(t.samples.map((s) => s.dur)))), ...cto,
          ...(vid ? [full("stss", 0, ...((k) => [n32(k.length), n32(...k)])(t.samples.flatMap((s, i) => (s.key ? [i + 1] : []))))] : []),
          full("stsc", 0, ...((r) => [n32(r.length), n32(...r.flatMap(([i, c]) => [i + 1, c, 1]))])(chunks.map((c, i) => [i, c.n]).filter(([i, c]) => !i || c !== chunks[i - 1].n))),
          full("stsz", 0, n32(0, t.samples.length), n32(...t.samples.map((s) => s.size))),
          full("stco", 0, n32(chunks.length), n32(...chunks.map((c) => c.at + offs)))))));
}
function esds(t) {
  const d = (tag, ...p) => { const b = p.reduce((n, x) => n + x.length, 0), o = new Uint8Array(b + 2); o[0] = tag; o[1] = b; let k = 2; for (const x of p) { o.set(x, k); k += x.length; } return o; };
  return full("esds", 0, d(3, n16(2), n8(0), d(4, n8(0x40, 0x15, 0, 0, 0), n32(t.bps, t.bps), d(5, t.config)), d(6, n8(2))));
}

/** يجمع لقطات وصوت مرمّزة ويطلع Blob واحد جاهز. فيه أجزاء صغيرة عشان ما تنتفخ ذاكرة الجوال. */
export class Muxer {
  constructor() { this.tracks = {}; this.parts = []; this.hold = []; this.held = 0; this.at = 0; }
  /** t: {kind, scale, dur, config, w, h, color, full | rate, ch, bps, skip} */
  open(name, t) { this.tracks[name] = { samples: [], chunks: [], ...t }; }
  add(name, list) {
    if (!list.length) return;
    const t = this.tracks[name];
    t.chunks.push({ at: this.at, n: list.length });
    for (const { data, ...s } of list) {
      t.samples.push({ ...s, size: data.length });
      this.hold.push(data); this.held += data.length; this.at += data.length;
    }
    if (this.held > 4 << 20) this._flush();
  }
  _flush() { if (this.held) this.parts.push(new Blob(this.hold)); this.hold = []; this.held = 0; }
  finish() {
    this._flush();
    const movie = 90000, ts = Object.values(this.tracks).filter((t) => t.samples.length), ftyp = box("ftyp", enc("isom"), n32(512), enc("isomiso2avc1mp41"));
    const moov = (offs) => box("moov", full("mvhd", 0, n32(0, 0, movie, Math.round(Math.max(...ts.map((t) => t.dur)) * movie), 0x10000), n16(0x100, 0), n32(0, 0), EYE, new Uint8Array(24), n32(ts.length + 1)), ...ts.map((t, i) => trak(i + 1, t, offs, movie)));
    const m = moov(ftyp.length + moov(0).length + 8);
    return new Blob([ftyp, m, n32(this.at + 8), enc("mdat"), ...this.parts], { type: "video/mp4" });
  }
}
