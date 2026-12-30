// التشغيل: الصوت هو ساعة المشروع، والصورة تلحقه
import { Mixer } from "./mix.js";
import { RATE } from "./dsp.js";

const BLOCK = 0.2;
export class Player {
  playing = false; _t = 0; _run = 0;
  /** لازم تنادى من لمسة، وإلا الآيفون يمنع الصوت */
  wake() {
    if (!this.ctx) {
      this.ctx = new AudioContext({ sampleRate: RATE, latencyHint: "playback" });
      this.out = this.ctx.createGain(); this.out.connect(this.ctx.destination);
      try { navigator.audioSession.type = "playback"; } catch {}  // يشتغل حتى والجوال صامت
    }
    if (this.ctx.state !== "running") return this.ctx.resume().catch(() => {});
  }
  play(t) {
    this.stop();
    this.wake();
    this.playing = true; this._t = t; this.t0 = t; this.at = 0; this.end = 0; this.nodes = new Set();
    this._loop(++this._run, new Mixer(t));
  }
  async _loop(run, mix) {
    const { ctx, nodes } = this, n = BLOCK * RATE;
    while (run === this._run) {
      if (this.at && this.end - ctx.currentTime > 0.8) { await new Promise((r) => setTimeout(r, 60)); continue; }
      const [l, r] = await mix.next(n);
      if (run !== this._run) return;
      const b = ctx.createBuffer(2, n, RATE), s = ctx.createBufferSource();
      b.copyToChannel(l, 0); b.copyToChannel(r, 1);
      s.buffer = b; s.connect(this.out);
      const soon = ctx.currentTime + 0.05;
      if (!this.at) { this.at = this.end = soon; }
      else if (this.end < ctx.currentTime + 0.01) { this.at += soon - this.end; this.end = soon; }  // الصوت تأخر تجهيزه: نوقف الساعة معه
      s.start(this.end);
      this.end += BLOCK;
      nodes.add(s); s.onended = () => nodes.delete(s);
    }
  }
  /** الزمن على التايم لاين حسب اللي يسمعه المستخدم */
  time() {
    if (this.playing && this.at) {
      const now = Math.min(this.ctx.currentTime - Math.min(this.ctx.outputLatency || 0, 0.3), this.end);
      this._t = Math.max(this._t, this.t0 + now - this.at);
    }
    return this._t;
  }
  stop() {
    this._run++; this.playing = false;
    for (const s of this.nodes ?? []) { try { s.stop(); } catch {} }
    this.nodes = null;
  }
}
/** صوت قصير لحاله، لتجربة الأصوات الجاهزة */
export async function preview(player, url) {
  await player.wake();
  const b = await player.ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
  player.shot?.stop();
  const s = (player.shot = player.ctx.createBufferSource());
  s.buffer = b; s.connect(player.ctx.destination); s.start();
  return b.duration;
}
