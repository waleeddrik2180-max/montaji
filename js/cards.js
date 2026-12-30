// بطاقات حية: كل مؤثر وفلتر وانتقال يتحرك على لقطة من مقطعك نفسه
import { Stage, PLAIN } from "./stage.js";
import { FILTERS, fx_no, tr_no } from "./fx.js";
import { NEUTRAL } from "./lists.js";
import { h } from "./ui.js";

const SIZE = 132;
let gl, live = new Set(), running = false, look = null, tex = [null, null], uploaded = [null, null];
const seen = new IntersectionObserver((es) => { for (const e of es) { if (e.isIntersecting) live.add(e.target); else live.delete(e.target); } if (live.size && !running) { running = true; requestAnimationFrame(tick); } }, { rootMargin: "40px" });

/** لقطة مربعة من صورة، أو تدرج إذا ما فيه مقطع */
export function square(img, w, h2) {
  const c = document.createElement("canvas"), x = c.getContext("2d");
  c.width = c.height = 256;
  if (img) { const s = Math.min(w, h2); x.drawImage(img, (w - s) / 2, (h2 - s) / 2, s, s, 0, 0, 256, 256); }
  else { const g = x.createLinearGradient(0, 0, 256, 256); g.addColorStop(0, "#ffc61a"); g.addColorStop(0.5, "#c9622c"); g.addColorStop(1, "#123f36"); x.fillStyle = g; x.fillRect(0, 0, 256, 256); x.fillStyle = "#fff"; x.beginPath(); x.arc(128, 118, 46, 0, 7); x.fill(); x.fillStyle = "#1a1509"; x.fillRect(60, 178, 136, 16); }
  return c;
}
export const set_pictures = (a, b = a) => { look = [a, b]; };

function draw(card, t) {
  const s = gl, g = s.gl, { kind, key } = card.dataset, base = { ...PLAIN, view: [SIZE, SIZE], px: [SIZE, SIZE], t };
  look.forEach((img, i) => { tex[i] ??= s._texture(); if (uploaded[i] !== img) { uploaded[i] = img; g.bindTexture(g.TEXTURE_2D, tex[i]); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, img); } });
  const quad = (p, i, v, m = [1, 0, 0, 1, 0.5, 0.5]) => { g.bindTexture(g.TEXTURE_2D, tex[i]); s._set(p, { ...base, ...v, rgb: 0, m: [m[0] * 2, m[1] * -2, 0, m[2] * 2, m[3] * -2, 0, m[4] * 2 - 1, 1 - m[5] * 2, 1] }); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); };
  g.viewport(0, 0, SIZE, SIZE); g.clearColor(0, 0, 0, 1); g.clear(g.COLOR_BUFFER_BIT);
  g.blendFuncSeparate(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA, g.ONE, g.ONE_MINUS_SRC_ALPHA);
  if (kind === "trans") {
    const p = Math.min(1, Math.max(0, ((t % 1.9) - 0.45) / 0.9)), pr = s.clip_program(0, tr_no(p > 0 && p < 1 ? key : ""), false, false, false);
    if (!pr) return false;
    const e = p * p * (3 - 2 * p), e2 = e * e * (3 - 2 * e), go = (inc) => {
      let x = 0, y = 0, z = 1, r = 0;
      if (key === "slide") x = inc ? 1 - e : -e; if (key === "whip") x = inc ? 1 - e2 : -e2; if (key === "push") y = inc ? 1 - e : -e;
      if (key === "zoom") z = inc ? 0.55 + 0.45 * e : 1 + e * 1.6;
      if (key === "spin") { r = inc ? (e - 1) * 90 : e * 90; z = inc ? 1.8 - 0.8 * e : 1 + 0.8 * e; }
      const a = (r * Math.PI) / 180; return [Math.cos(a) * z, Math.sin(a) * z, -Math.sin(a) * z, Math.cos(a) * z, 0.5 + x, 0.5 + y];
    };
    if (p <= 0 || !key) quad(pr, 0, {}); else if (p >= 1) quad(pr, 1, {});
    else { quad(pr, 0, { trp: p }, go(false)); quad(pr, 1, { trp: p, tr_in: true }, go(true)); }
  } else {
    const pr = s.clip_program(kind === "fx" ? fx_no(key) : 0, 0, false, false, false);
    if (!pr) return false;
    const v = {}, f = kind === "filter" ? FILTERS[key]?.[1] ?? {} : {};
    if (Object.keys(f).length) { v.f_amt = 1; for (const k in NEUTRAL) v["f_" + k] = f[k] ?? NEUTRAL[k]; }
    quad(pr, 0, v);
  }
  card._x.drawImage(s.canvas, 0, 0);
  return true;
}
let last = 0;
function tick(now) {
  for (const c of live) if (!c.isConnected) { live.delete(c); seen.unobserve(c); }
  if (!live.size) { running = false; return; }
  requestAnimationFrame(tick);
  if (now - last < 45 || document.hidden) return;  // 20 لقطة بالثانية تكفي وتوفر البطارية
  last = now;
  gl ??= new Stage(Object.assign(document.createElement("canvas"), { width: SIZE, height: SIZE }));
  if (!gl.gl) { tex = [null, null]; uploaded = [null, null]; return; }
  let fresh = 0;
  for (const c of live) {
    if (c.dataset.kind === "filter" && c.done === look?.[0]) continue;  // الفلتر ثابت، يكفي مرة
    if (!c.ready && fresh >= 2) continue;  // تجميع المؤثرات ثقيل: اثنين في كل مرة
    if (!c.ready) fresh++;
    if (draw(c, now / 1000 + c.phase)) { c.ready = true; c.done = look[0]; }
  }
}
/** items: {مفتاح: اسم} */
export function cards(kind, items, cur, on) {
  const box = h("div.cards", { role: "radiogroup" });
  for (const k in items) {
    const c = h("canvas", { width: SIZE, height: SIZE });
    const b = h("button", { type: "button", role: "radio", "aria-checked": String(k === cur), "data-kind": kind, "data-key": k, onclick: () => { for (const x of box.children) x.setAttribute("aria-checked", String(x === b)); on(k); } }, c, h("span", {}, items[k]));
    b._x = c.getContext("2d"); b.phase = box.children.length * 0.17;  // كل بطاقة بوقتها، مو كلها مع بعض
    if (look) b._x.drawImage(look[0], 0, 0, SIZE, SIZE);
    box.append(b);
    seen.observe(b);
  }
  return box;
}
