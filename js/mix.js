// مزج الصوت: المعاينة والتصدير يسحبون من نفس المازج (audio_mix.gd). كل شي 48 ألف عينة وستيريو.
import { P } from "./project.js";
import { threshold } from "./ai.js";
import { voice_chain } from "./voices.js";
import { RATE, pair, biquad, compressor, gate } from "./dsp.js";

const AHEAD = 0.2 * RATE;  // يسبق الكلام بخُمس ثانية عشان ينزل بنعومة
const TALK = 0, READY = -1;
/** الأصوات الجاهزة ما ينخفض لها أحد، واللي عليه «اخفضه وقت الكلام» له قناة على قد مقدار الخفض */
const bus_of = (c) => (c.duck > 0 ? c.duck : /(^|\/)sfx\//.test(c.path) ? READY : TALK);

/** مقطع واحد: مصدره وسرعته ومؤثره وصوته وتلاشيه، ينسحب بالترتيب من وين ما بدأنا */
class Strip {
  constructor(c, at) {
    const m = P.info(c), from = Math.round(c.start * RATE);
    this.c = c; this.at = at - from; this.len = Math.round((c.start + c.dur) * RATE) - from;
    let p = Math.round((c.in + (this.at / RATE) * c.speed) * RATE);
    this.src = voice_chain({ pull: (n) => m.sound.read((p += n) - n, n) }, c, m);
  }
  /** يضيف n عينة على out من مكانها */
  async add(out, off, n) {
    const { c } = this;
    const [l, r] = await this.src.pull(n), fi = Math.max(c.fade_in ?? 0, 0.004) * RATE, fo = Math.max(c.fade_out ?? 0, 0.004) * RATE;
    for (let i = 0, k = this.at; i < n; i++, k++) {
      let g = c.vol;
      if (k < fi) g *= k / fi;
      if (this.len - k < fo) g *= (this.len - k) / fo;
      out[0][off + i] += l[i] * g; out[1][off + i] += r[i] * g;
    }
    this.at += n;
  }
}

/** كل مقاطع قناة وحدة */
class Bus {
  constructor(list, at) { this.list = list; this.at = at; this.live = new Map(); }
  async pull(n) {
    const out = pair(n), jobs = [], b = this.at + n;
    for (const c of this.list) {
      const s = Math.round(c.start * RATE), e = Math.round((c.start + c.dur) * RATE);
      if (s >= b) continue;
      if (e <= this.at) { this.live.delete(c.id); continue; }
      const from = Math.max(s, this.at);
      let st = this.live.get(c.id);
      if (!st) this.live.set(c.id, (st = new Strip(c, from)));
      jobs.push(st.add(out, from - this.at, Math.min(e, b) - from).catch((x) => console.warn("صوت", c.path, x)));
    }
    this.at = b;
    await Promise.all(jobs);
    return out;
  }
}

/** ما يخلي الصوت يتعدى الحد: يشوف 5 أجزاء من الألف قدام وينزل قبل القمة بنعومة */
class Limiter {
  constructor(max = 0.97) { this.max = max; this.L = 240; this.buf = pair(0); this.g = 1; this.need = new Float32Array(0); this.hist = new Float32Array(this.L).fill(1); }
  /** x فيه n عينة جديدة. يرجع نفس العدد متأخر L */
  push(x) {
    const { L, max } = this, n = x[0].length, buf = pair(this.buf[0].length + n);
    x.forEach((c, k) => { buf[k].set(this.buf[k]); buf[k].set(c, this.buf[k].length); });
    const m = Math.max(0, buf[0].length - L), out = [buf[0].slice(0, m), buf[1].slice(0, m)];
    let top = 0;
    for (const c of buf) for (let i = 0; i < c.length; i++) { const a = c[i] < 0 ? -c[i] : c[i]; if (a > top) top = a; }
    if (top > max || this.g < 0.99999) {
      const req = new Float32Array(buf[0].length);
      for (let i = 0; i < req.length; i++) { const a = Math.max(Math.abs(buf[0][i]), Math.abs(buf[1][i])); req[i] = a > max ? max / a : 1; }
      const q = [], low = new Float32Array(m), rel = 1 - Math.exp(-1 / (0.05 * RATE));  // أقل قيمة في النافذة القادمة
      for (let i = 0; i < req.length; i++) {
        while (q.length && req[q.at(-1)] >= req[i]) q.pop();
        q.push(i);
        const s = i - L;
        if (s >= 0 && s < m) { while (q[0] < s) q.shift(); low[s] = req[q[0]]; }
      }
      const H = this.hist; let sum = H.reduce((a, b) => a + b, 0), g = this.g;
      for (let i = 0; i < m; i++) {
        g = Math.min(low[i], g + (1 - g) * rel);
        const j = (this.hi = ((this.hi ?? -1) + 1) % L);
        sum += g - H[j]; H[j] = g;
        const k = Math.min(sum / L, req[i]);
        out[0][i] *= k; out[1][i] *= k;
      }
      this.g = g;
    }
    this.buf = [buf[0].slice(m), buf[1].slice(m)];
    return out;
  }
}

export class Mixer {
  constructor(t0) {
    const at = Math.max(0, Math.round(t0 * RATE)), all = P.clips.filter((c) => c.kind !== "text" && P.has_audio(c) && c.vol > 0.001 && P.info(c).sound), by = new Map();
    for (const c of all) { const b = bus_of(c); by.set(b, [...(by.get(b) ?? []), c]); }
    const talk = by.get(TALK) ?? [], low = [...by.keys()].filter((b) => b > 0);
    this.lim = new Limiter();
    this.first = true;
    if (!low.length || !talk.length) { this.mix = new Bus(all, at); return; }
    this.rest = new Bus(by.get(READY) ?? [], at);
    this.talk = new Bus(talk, at);
    let bar = -50;  // أعلى من ضجيج المكان في كل تسجيلات الكلام
    for (const c of talk) bar = Math.max(bar, P.info(c).env ? threshold(P.info(c).env, 0.35) : -40);
    this.key = [biquad("highpass", 180), biquad("lowpass", 4000)];
    this.gate = gate({ threshold: 10 ** (Math.min(Math.max(bar + 4, -50), -22) / 20), ratio: 9000, attack: 5, release: 300 });
    this.low = low.map((b) => ({ b, bus: new Bus(by.get(b), at), comp: compressor({ threshold: 0.01, ratio: 20, attack: 60, release: 450 }) }));
    this.ahead = null;
  }
  async _raw(n) {
    if (this.mix) return this.mix.pull(n);
    if (!this.ahead) this.ahead = await this.talk.pull(AHEAD);  // الكلام دايماً متقدم على الباقي
    const [fresh, out, ...lows] = await Promise.all([this.talk.pull(n), this.rest.pull(n), ...this.low.map((x) => x.bus.pull(n))]);
    const all = this.ahead.map((a, k) => { const x = new Float32Array(a.length + n); x.set(a); x.set(fresh[k], a.length); return x; });
    this.ahead = all.map((a) => a.slice(n));
    for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) out[k][i] += all[k][i];
    const key = fresh.map((x) => x.slice());
    for (const f of this.key) f(key);
    for (let i = 0; i < n; i++) {
      const g = this.gate(key[0][i], key[1][i]) * 15.849, l = key[0][i] * g, r = key[1][i] * g;
      this.low.forEach((x, j) => { const k = x.comp(l, r) * x.b + 1 - x.b; out[0][i] += lows[j][0][i] * k; out[1][i] += lows[j][1][i] * k; });
    }
    return out;
  }
  /** أول n عينة ما طلعت بعد: [يسار، يمين] */
  async next(n) {
    const more = this.first ? this.lim.L : 0;
    this.first = false;
    return this.lim.push(await this._raw(n + more));
  }
}
