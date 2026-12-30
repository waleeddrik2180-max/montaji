// يعيد عمليات القص اللي طلعت من نسخة الكمبيوتر (ops.gd) ويقارن كل نتيجة: node tools/ops.mjs ops.jsonl
import fs from "node:fs"; import { P } from "../js/project.js";
const media = { a: { path: "a", type: "video", dur: 20, fps: 30, w: 1920, h: 1080, audio: 1 }, b: { path: "b", type: "video", dur: 7.3, fps: 60, w: 1080, h: 1920, audio: 1 }, i: { path: "i", type: "image", dur: 0, w: 800, h: 600 }, s: { path: "s", type: "audio", dur: 5, audio: 1 } };
const run = {
  add: (m, t, k) => P.add_media(media[m], t, k),
  text: (t, d, cap) => P.add_text(t, { text: "واحد اثنين ثلاثة", size: 90, ...(cap && { auto: true, words: ["واحد", "اثنين", "ثلاثة"].map((w, i) => ({ w, t: (i * d) / 3, d: d / 3 })) }) }, d),
  split: (t) => P.split_at(t), select: (id) => P.select(id), delete: (ids) => P.delete(ids), dup: (ids) => P.duplicate_clips(ids),
  trim: (id, l, d) => { P.mark(); P.trim_anchored(P.get_clip(id), l, d); P.touch(); },
  speed: (id, v) => { const c = P.get_clip(id); if (c.speed) { P.mark(); P.set_speed([c], v); P.touch(); } },
  move: (id, t) => { const c = P.get_clip(id); if (c.kind === "main") { P.mark(); P.move_main([c], t); P.touch(); } },
  freeze: (id, t) => { const c = P.get_clip(id); if (c.kind === "main" || c.kind === "overlay") P.freeze(c, t, media.i); },
  cut: (id, a, b) => { if (P.get_clip(id).kind === "main") P.cut_ranges({ [id]: [[a, b]] }); },
  undo: () => P.undo(),
};
function diff(a, b, at = "") {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 1e-6 ? "" : `${at}: ${a} ≠ ${b}`;
  if (a && b && typeof a === "object") {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = diff(a[k], b[k], at + "." + k); if (d) return d; }
    return "";
  }
  return a === b ? "" : `${at}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`;
}
/** نصين متداخلين 0.001 بالضبط: مسار كل واحد يحسمه آخر رقم في الكسر، والنتيجتين صح */
const tie = (cs) => cs.some((a) => cs.some((b) => a !== b && a.kind === b.kind && Math.abs(a.start + a.dur - 0.001 - b.start) < 1e-9));
const byId = (cs) => [...cs].sort((x, y) => x.id - y.id);
let seed = -1, n = 0, bad = 0, ties = 0;
for (const line of fs.readFileSync(process.argv[2], "utf8").trim().split("\n")) {
  const { seed: s, op, after, sel } = JSON.parse(line);
  if (s !== seed) { seed = s; P.begin("x", "", { x: 1080, y: 1920 }); P.media = media; }
  run[op[0]](...op.slice(1));
  const mine = JSON.parse(P.snapshot());
  const d = diff(byId(after.clips), byId(mine.clips)) || diff(after.next, mine.next, "next") || diff(sel, P.picked, "sel") || diff(after.fps, mine.fps, "fps");
  n++;
  if (d.includes(".lane") && tie(after.clips)) { ties++; P._restore(JSON.stringify(after)); }
  else if (d) { if (bad++ < 5) console.log("FAIL", s, n, JSON.stringify(op), d); P._restore(JSON.stringify(after)); }
}
console.log(`${bad ? "FAIL" : "PASS"}  ${n} عملية قص طلعت مثل نسخة الكمبيوتر (${bad} مختلفة، ${ties} تعادل)`);
process.exit(bad ? 1 : 0);
