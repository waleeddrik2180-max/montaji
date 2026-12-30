// يرسم لحظة واحدة من المشروع على WebGL. المعاينة والتصدير نفس الكود بالضبط (stage.gd)
import FRAG from "./clip.frag.js";
import { P } from "./project.js";
import { NEUTRAL } from "./lists.js";
import { FILTERS, fx_no, tr_no, motion } from "./fx.js";
import { open_video, paint } from "./media.js";
import { TextLayer } from "./text.js";

const VERT = `#version 300 es
in vec2 p; uniform mat3 m; out vec2 vUV;
void main() { vUV = p; gl_Position = vec4((m * vec3(p - 0.5, 1.0)).xy, 0.0, 1.0); }`;
const FLAT = `#version 300 es
precision mediump float; in vec2 vUV; out vec4 o; uniform sampler2D rgb;
void main() { o = texture(rgb, vUV); }`;

// المدة تتقرب في الملف المحفوظ: بدون هالهامش يطوّل الكابشن لقطة بعد القطعة
const live = (t, a, b) => t >= a - 0.00001 && t < b - 0.00001;
const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const place = (x, y, deg, sx, sy) => { const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return [c * sx, s * sx, -s * sy, c * sy, x, y]; };
const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

/** مدة الانتقال اللي قبل المقطع i، محدودة بأقصر جار */
export function trans_dur(ms, i) {
  if (i <= 0 || i >= ms.length || !ms[i].trans) return 0;
  return Math.min(ms[i].trans.dur, Math.min(ms[i].dur, ms[i - 1].dur) * 0.9);
}
export const crop_of = (c) => c.crop ?? [0, 0, 1, 1];
/** حجم المقطع داخل الشاشة قبل التكبير، وبعد قص إطاره */
export function fit_of(c) {
  const m = P.info(c), k = crop_of(c), x = Math.max(m.w ?? 1, 1) * k[2], y = Math.max(m.h ?? 1, 1) * k[3], s = Math.min(P.size.x / x, P.size.y / y);
  return { x: x * s, y: y * s };
}

/** قيم الشيدر بدون أي تعديل */
export const PLAIN = { turn: 0, lods: 0, asp: 1, t: 0, flip: false, crop: [0, 0, 1, 1], trp: 0, tr_in: false, bright: 0, contrast: 1, sat: 1, temp: 0, vig: 0, sharp: 0, f_amt: 0, opacity: 1, amt: 0.6 };

export class Stage {
  constructor(canvas) {
    this.canvas = canvas; this.view = { x: canvas.width, y: canvas.height };
    this.layers = new Map(); this.text = new TextLayer(); this.solo = -1; this.waiting = false;
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.gl = null; });
    canvas.addEventListener("webglcontextrestored", () => { this._init(); this.onrestore?.(); });
    this._init();
  }
  _init() {
    const gl = (this.gl = this.canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: false }));
    if (!gl) throw Error("المتصفح ما يدعم WebGL2");
    this.programs = new Map();
    this.par = gl.getExtension("KHR_parallel_shader_compile");
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    this.max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.over = this._texture();
    this.text.sig = "";
    for (const l of this.layers.values()) { l.tex = null; l.key = undefined; }
  }
  resize(w, h) {
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.view = { x: w, y: h };
  }

  // ---------- الشيدر: نسخة مخصصة لكل مؤثر وانتقال، أخف بكثير على الجوال من نسخة وحدة فيها كل شي ----------
  _program(sig, frag, now) {
    const gl = this.gl;
    let p = this.programs.get(sig);
    if (!p) {
      const h = gl.createProgram(), sh = [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag()]].map(([k, src]) => { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(h, s); return s; });
      gl.bindAttribLocation(h, 0, "p");
      gl.linkProgram(h);
      this.programs.set(sig, (p = { h, sh, at: {} }));
    }
    if (!p.ready) {
      if (!now && this.par && !gl.getProgramParameter(p.h, this.par.COMPLETION_STATUS_KHR)) return null;
      if (!gl.getProgramParameter(p.h, gl.LINK_STATUS)) { if (gl.isContextLost()) return null; throw Error(sig + ": " + p.sh.map((s) => gl.getShaderInfoLog(s)).join("\n") + gl.getProgramInfoLog(p.h)); }
      for (let i = gl.getProgramParameter(p.h, gl.ACTIVE_UNIFORMS); i--; ) { const u = gl.getActiveUniform(p.h, i); p.at[u.name] = [gl.getUniformLocation(p.h, u.name), u.type]; }
      p.sh.forEach((s) => gl.deleteShader(s));
      p.ready = true;
    }
    return p;
  }
  clip_program(fx, tr, key, back, now = true) {
    return this._program([fx, tr, key, back].join(), () => `#version 300 es\nconst int fx = ${fx};\nconst int tr = ${tr};\nconst bool key_on = ${!!key};\nconst bool backdrop = ${!!back};\n` + FRAG, now);
  }
  _set(p, vals) {
    const gl = this.gl;
    gl.useProgram(p.h);
    for (const k in vals) {
      const u = p.at[k], v = vals[k];
      if (!u) continue;
      switch (u[1]) {
        case gl.FLOAT: gl.uniform1f(u[0], v); break;
        case gl.INT: case gl.BOOL: case gl.SAMPLER_2D: gl.uniform1i(u[0], v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u[0], v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u[0], v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u[0], v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u[0], false, v);
      }
    }
  }
  _texture() {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  /** إذا المتصفح ما يرفع لقطة الفيديو للكرت مباشرة نمررها على لوحة عادية */
  _image(img) {
    const gl = this.gl, put = (x) => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, x);
    if (this.sure || !("displayWidth" in img)) return put(img);
    if (!this.pass) {
      try { gl.getError(); put(img); if (!gl.getError()) { this.sure = true; return; } } catch (e) { console.warn("رفع", e); }
      this.pass = document.createElement("canvas");
    }
    const w = img.displayWidth ?? img.videoWidth ?? img.width, h = img.displayHeight ?? img.videoHeight ?? img.height;
    if (this.pass.width !== w || this.pass.height !== h) Object.assign(this.pass, { width: w, height: h });
    const c = this.pass.getContext("2d");
    c.clearRect(0, 0, w, h); c.drawImage(img, 0, 0, w, h);
    put(this.pass);
  }
  _upload(l, shot, m) {
    const gl = this.gl;
    l.tex ??= this._texture();
    if (l.key === shot.key) return;
    l.key = shot.key;
    gl.bindTexture(gl.TEXTURE_2D, l.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    this._image(shot.img);
    // تصغير كبير بدون طبقات أصغر يطلع منقّط
    const big = Math.max(m.w, m.h) > Math.max(this.view.x, this.view.y) * 1.5 || m.type === "image";
    l.lods = big ? Math.floor(Math.log2(Math.max(m.w, m.h))) : 0;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, big ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (big) gl.generateMipmap(gl.TEXTURE_2D);
  }

  // ---------- وش الظاهر الحين ----------
  plan(t) {
    const out = { video: [], text: [], soon: [] }, one = P.get_clip(this.solo);
    if (one) {
      out.video.push({ c: { ...one, kind: "overlay", crop: [0, 0, 1, 1], x: 0, y: 0, scale: 1, rot: 0, opacity: 1, fx: "", loop: "", anim_in: "", anim_out: "", key: false }, lt: Math.min(Math.max(t - one.start, 0), one.dur) });
      return out;
    }
    const ms = P.of("main");
    ms.forEach((c, i) => {
      const d0 = trans_dur(ms, i), d1 = trans_dur(ms, i + 1), a = c.start - d0 / 2, b = c.start + c.dur + d1 / 2, v = { c, lt: t - c.start };
      if (live(t, a, b)) {
        if (d0 > 0 && t < c.start + d0 / 2) Object.assign(v, { tr: c.trans.type, p: (t - a) / d0, incoming: true });
        else if (d1 > 0 && t >= c.start + c.dur - d1 / 2) Object.assign(v, { tr: ms[i + 1].trans.type, p: (t - (c.start + c.dur - d1 / 2)) / d1 });
        out.video.push(v);
      } else if (a > t && a < t + 1) out.soon.push({ c, lt: -d0 / 2 });
    });
    for (const c of P.of("overlay").sort((x, y) => x.lane - y.lane)) {
      if (live(t, c.start, c.start + c.dur)) out.video.push({ c, lt: t - c.start });
      else if (c.start > t && c.start < t + 1) out.soon.push({ c, lt: 0 });
    }
    for (const c of P.of("text").sort((x, y) => x.lane - y.lane)) if (live(t, c.start, c.start + c.dur)) out.text.push([c, t - c.start]);
    return out;
  }
  _src_time(c, lt) {
    const f = Math.max(Math.floor(lt * P.fps + 0.001), -Math.floor((c.in / c.speed) * P.fps));
    return Math.max(0, c.in + (f / P.fps) * c.speed);
  }
  _open(c) {
    const m = P.info(c);
    if (!m.file) return null;
    let l = this.layers.get(c.id);
    if (l && l.m !== m) { this._drop(c.id, l); l = null; }
    if (!l) {
      this.layers.set(c.id, (l = { m }));
      if (m.type === "video") {  // نكمل بنفس المفكّك إذا المقطع اللي قبل من نفس الملف
        const s = this.spare;
        if (s && s.m === m) { Object.assign(l, s); this.spare = null; } else l.src = open_video(m);
      }
    }
    if (l.src?.broken) {  // معالج الجوال ما قدر يفكه: نكمل بعنصر الفيديو العادي
      console.warn("فيديو", m.path, l.src.broken);
      m.plain = true; m.turn = 0; l.src.close(); l.src = open_video(m); l.key = undefined;
    }
    l.used = this.tick;
    return l;
  }
  _drop(id, l) {
    this.layers.delete(id);
    if (l.src && l.m.type === "video") { this._free(this.spare); this.spare = l; } else this._free(l);
  }
  _free(l) { l?.src?.close(); if (l?.tex) this.gl?.deleteTexture(l.tex); }
  _sweep() { for (const [id, l] of this.layers) if (l.used !== this.tick) this._drop(id, l); }
  clear() { for (const l of this.layers.values()) this._free(l); this.layers.clear(); this._free(this.spare); this.spare = null; }

  /** صورة لقطة وحدة من مقطع، بمقاس الأصل */
  async grab(c, time) {
    const l = this._open(c), shot = l?.src && (await l.src.exact(time).catch(() => null)), m = l?.m;
    if (!shot) return null;
    const k = Math.min(1, 2160 / Math.max(m.w, m.h));
    return paint(shot.img, m.turn ?? 0, Math.round(m.w * k), Math.round(m.h * k));
  }
  /** اللقطة الظاهرة الحين من المقطع بدون مؤثرات، مربعة. لبطاقات المؤثرات. نادِ draw بعدها على طول */
  still(c, px = 256) {
    const gl = this.gl, l = this.layers.get(c.id), out = document.createElement("canvas");
    if (!gl || !l?.tex || this.canvas.width < 8) return null;
    out.width = out.height = px;
    const s = Math.min(px, this.canvas.width, this.canvas.height), { w, h } = l.m, crop = w > h ? [(1 - h / w) / 2, 0, h / w, 1] : [0, (1 - w / h) / 2, 1, w / h];
    gl.viewport(0, 0, s, s);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, l.tex); gl.blendFunc(gl.ONE, gl.ZERO);
    this._quad(this.clip_program(0, 0, false, false), { ...PLAIN, view: [s, s], px: [s, s], turn: l.m.turn ?? 0, crop }, [P.size.x, 0, 0, P.size.y, P.size.x / 2, P.size.y / 2]);
    out.getContext("2d").drawImage(this.canvas, 0, this.canvas.height - s, s, s, 0, 0, px, px);
    return out;
  }
  /** المعاينة: يرسم أقرب شي جاهز. waiting تعني فيه لقطة ما وصلت */
  draw(t, playing = false) {
    if (!this.gl) return;
    this.tick = (this.tick ?? 0) + 1; this.waiting = false;
    const p = this.plan(t), shots = [];
    for (const v of p.video) {
      const l = this._open(v.c);
      if (!l) continue;
      const shot = l.m.type === "image" ? { img: l.m.img, key: "i", exact: true } : l.src.at(this._src_time(v.c, v.lt), playing, v.c.speed);
      if (!shot?.exact) this.waiting = true;
      if (shot) { this._upload(l, shot, l.m); }
      if (l.tex) shots.push([v, l]);
    }
    if (playing) for (const v of p.soon) { const l = this._open(v.c); if (l?.src?.goal !== undefined) l.src.at(this._src_time(v.c, v.lt)); }
    this._paint(shots, p.text);
    this._sweep();
  }
  /** التصدير: ينتظر كل لقطة بالضبط، وبعدها يرسم */
  async exact(t) {
    this.tick = (this.tick ?? 0) + 1;
    const p = this.plan(t), shots = [];
    for (const v of p.video) {
      let l = this._open(v.c);
      if (!l) continue;
      const time = this._src_time(v.c, v.lt);
      const shot = l.m.type === "image" ? { img: l.m.img, key: "i" } : await l.src.exact(time).catch(() => ((l = this._open(v.c)), l.src.exact(time)));
      this._upload(l, shot, l.m);
      shots.push([v, l]);
    }
    this._paint(shots, p.text);
    this._sweep();
  }

  _paint(shots, texts) {
    const gl = this.gl, { x: W, y: H } = this.view;
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const [v, l] of shots) this._clip(v, l);
    if (this.text.show(texts, W, H) || this.stale) {
      this.stale = false;
      gl.bindTexture(gl.TEXTURE_2D, this.over);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      if (!this.text.empty) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.text.canvas);
    }
    if (!this.text.empty) {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindTexture(gl.TEXTURE_2D, this.over);
      this._quad(this._program("text", () => FLAT, true), {}, [P.size.x, 0, 0, P.size.y, P.size.x / 2, P.size.y / 2]);
    }
  }
  _quad(p, vals, m) {
    const X = 2 / P.size.x, Y = -2 / P.size.y, gl = this.gl;
    this._set(p, { ...vals, rgb: 0, m: [m[0] * X, m[1] * Y, 0, m[2] * X, m[3] * Y, 0, m[4] * X - 1, m[5] * Y + 1, 1] });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  _clip({ c, lt, tr = "", p = 0, incoming = false }, l) {
    const gl = this.gl, mo = motion(c, lt), cs = P.size, e = p * p * (3 - 2 * p), e2 = e * e * (3 - 2 * e), fit = fit_of(c), crop = crop_of(c), lerp = (a, b, k) => a + (b - a) * k;
    let x = 0, y = 0, zoom = 1, rot = 0;
    switch (tr) {
      case "slide": x = cs.x * (incoming ? 1 - e : -e); break;
      case "whip": x = cs.x * (incoming ? 1 - e2 : -e2); break;
      case "push": y = cs.y * (incoming ? 1 - e : -e); break;
      case "zoom": zoom = incoming ? lerp(0.55, 1, e) : 1 + e * 1.6; break;
      case "spin": rot = incoming ? (1 - e) * -90 : e * 90; zoom = incoming ? lerp(1.8, 1, e) : lerp(1, 1.8, e);
    }
    const root = place(cs.x / 2 + x, cs.y / 2 + y, rot, zoom, zoom), f = FILTERS[c.filter ?? ""]?.[1] ?? {}, graded = Object.keys(f).length > 0;
    const vals = { view: [this.view.x, this.view.y], px: [this.view.x, this.view.y], turn: l.m.turn ?? 0, lods: l.lods ?? 0, asp: fit.x / fit.y, t: lt, flip: !!c.flip, crop, trp: p, tr_in: incoming, f_amt: graded ? c.filter_amt ?? 1 : 0, opacity: 1, vig: 0, sharp: 0, amt: 0 };
    for (const k of ["bright", "contrast", "sat", "temp"]) vals[k] = c[k] ?? NEUTRAL[k];
    if (graded) for (const k in NEUTRAL) vals["f_" + k] = f[k] ?? NEUTRAL[k];
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, l.tex);
    const a = c.opacity * mo.a, sx = fit.x * c.scale * mo.s, sy = fit.y * c.scale * mo.s, sprite = place((c.x + mo.x) * cs.x, (c.y + mo.y) * cs.y, c.rot + mo.r, sx, sy), n = tr_no(tr), fx = fx_no(c.fx);
    if (c.kind === "main") {
      // الخلفية المغبشة غالية، وما نرسمها إذا الصورة مغطية الشاشة كاملة
      const full = a >= 1 && !fx && !c.key && !l.m.alpha && c.rot + mo.r === 0 && sx / 2 - Math.abs((c.x + mo.x) * cs.x) >= cs.x / 2 - 0.5 && sy / 2 - Math.abs((c.y + mo.y) * cs.y) >= cs.y / 2 - 0.5;
      if (!full) {
        const k = Math.max(cs.x / fit.x, cs.y / fit.y) * 1.02;
        this._quad(this.clip_program(0, n, false, true), (c.bg ?? "blur") !== "blur" ? { ...vals, bright: -2 } : vals, mul(root, place(0, 0, 0, fit.x * k, fit.y * k)));
      }
    }
    this._quad(this.clip_program(fx, n, c.key, false), { ...vals, opacity: a, vig: c.vig ?? 0, sharp: c.sharp ?? 0, amt: c.fx_amt ?? 0.6, key_color: rgb(c.key_color ?? "00c800"), key_tol: c.key_tol ?? 0.25 }, mul(root, sprite));
  }
}
