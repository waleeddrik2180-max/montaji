// الدرس: يمشي مع الواحد خطوة خطوة على مقطع تجربة، وهو اللي يقص ويكتب بنفسه. الخطوات قائمة تحت، والباقي يمشّيها
import { P } from "./project.js";
import { app } from "./app.js";
import * as panels from "./panels.js";
import { h, button, dialog, pct } from "./ui.js";

const $ = (q) => document.querySelector(q), nap = (ms) => new Promise((r) => setTimeout(r, ms)), clamp = (v, a, b) => Math.min(Math.max(v, a), Math.max(a, b));
const GLOVE = '<rect x="20" y="6" width="13" height="42" rx="6.5"/><rect x="18" y="32" width="36" height="30" rx="13"/><rect x="7" y="37" width="18" height="13" rx="6.5" transform="rotate(38 16 43)"/>';
const HAND = `<svg viewBox="0 0 64 76" width="54" height="64"><g stroke="#2a0f12" stroke-width="7" stroke-linejoin="round">${GLOVE}<rect x="23" y="61" width="26" height="9" rx="3"/></g><rect x="23" y="61" width="26" height="9" rx="3" fill="#ffc61a"/><g fill="#fff6df">${GLOVE}</g><path d="M34 38v9M43 39v8" stroke="#2a0f12" stroke-width="3" stroke-linecap="round"/></svg>`;
const PARTS = { "القص": "#7d7467", "النص": "#c9622c", "المؤثرات": "#6a5a9e", "الصوت والذكي": "#20705f", "التصدير": "#e0a800" };

/** مقطع التجربة: يبدأ ينزل من شاشة الترحيب. وإذا ما وصل ولا شي ١٥ ثانية فالنت مقطوع، ما نخليه يطالع الشاشة */
let clip = null, got = 0;
const soon = (p, why = "ما وصل شي من ١٥ ثانية") => Promise.race([p, nap(15000).then(() => { throw Error(why); })]);
export const fetch_clip = () => (clip ??= (async () => {
  const r = await soon(fetch("demo/cup.mp4")), all = +r.headers.get("content-length"), rd = r.body.getReader(), out = [];
  if (!r.ok) throw Error("الرد " + r.status);
  for (let n = 0, x; !(x = await soon(rd.read())).done; got = n / all) { out.push(x.value); n += x.value.length; }
  return new Blob(out, { type: "video/mp4" });
})().catch((e) => { clip = null; got = 0; throw e; }));

const mains = () => P.of("main"), word = () => P.of("text")[0];
/** لحظة من المقطع الأصلي وين صارت في الشريط بعد القص. الغلطة من 4 إلى 7 */
const when = (s) => { const c = mains().find((c) => s > c.in - 0.01 && s < c.in + c.dur + 0.01); return c ? c.start + s - c.in : 0; };
const red = () => mains().find((c) => c.in > 3 && c.in + c.dur < 8);

/** at: وين البقعة (زر، أو دالة ترجع مستطيل). done: متى انتهت. go: وش يسوي «سوّها لي». tap/swipe: حركة اليد. flag: علامة على الشريط */
function practice(line) {
  const at = (x, y, w, t) => { const r = line.c.getBoundingClientRect(); return new DOMRect(r.left + x, r.top + y, w, t); };
  const reach = (s) => ({ at: "#line", soft: true, flag: () => when(s), swipe: () => [line.x_of(when(s)), line.w / 2], done: () => Math.abs(app.time - when(s)) * line.zoom < 18 && !line.v, go: () => app.seek(when(s)), end: () => app.seek(when(s)) });
  const tab = (k) => ({ at: `[data-tab="${k}"]`, tap: true, done: () => panels.open === k, go: () => panels.show(k) });
  const open = (k) => { if (panels.open !== k) panels.show(k); };
  const clear = () => { panels.hide(); P.select(-1); };
  let mem, ready = false;
  return [
    { part: "القص", big: "لحظة بس", say: () => "أجيب مقطع التجربة" + (got > 0 && got <= 1 ? "، وصل " + pct(Math.floor(got * 10) / 10) : "."), btn: "", done: () => ready, start: async (stop) => {
      const mine = P.media, gone = () => P.media !== mine;  // تخطّى الدرس وهو ينزل
      try {
        const b = await fetch_clip(), m = !gone() && (await soon(app.ours("demo/cup.mp4", "مقطع التجربة", b), "نزل وعلّق وهو ينفتح"));
        if (gone()) return;
        if (!m) throw Error("نزل وما انفتح");
        P.add_media(m, 0); P.select(-1);
        for (let i = 0; m.busy && i < 60; i++) await nap(100);
        ready = true;
      } catch (e) { console.warn("الدرس", e); if (!gone()) stop(e); }
    } },
    { at: "#bar .flat", tap: true, big: "اضغط تشغيل", say: "هذا مقطع تجربة قصير، بنمنتجه سوا.", done: () => app.player.playing, go: () => app.play(0) },
    { at: "#view", big: () => (app.time < 4 ? "تفرّج عليه" : "هذي هي الغلطة!"), say: () => (app.time < 4 ? "فيه غلطة بالنص، بتعرفها أول ما تشوفها." : "بنقصها من أولها ومن آخرها، ونرميها."), done: () => !app.player.playing || app.time > 8.6, end: () => app.stop() },
    { ...reach(4), start: () => app.seek(1.6), big: "اسحب الشريط بإصبعك", say: "لين توصل علامة «هنا» للخط الأبيض. اللي تحت الخط الأبيض هو اللي تشوفه." },
    { at: '#bar [aria-label^="قص عند"]', tap: true, big: "اضغط «قص»", say: "المقطع ينقسم من عند الخط الأبيض. ما انحذف شي للحين.", done: () => mains().length > 1, go: () => app.split() },
    { ...reach(7), big: "اسحب لين آخر الغلطة", say: "نفس الحركة، لين توصل العلامة الثانية للخط الأبيض." },
    { at: '#bar [aria-label^="قص عند"]', tap: true, big: "قص مرة ثانية", say: "كذا تصير الغلطة قطعة لحالها.", done: () => mains().length > 2, go: () => app.split() },
    { start: () => P.select(-1), at: () => { const c = red(), r = c && line.rect_of(c); return r && at(r.x + 22, r.y, r.w - 44, r.h); }, tap: true, big: "اضغط على القطعة الحمراء", say: "إذا صار حولها إطار أصفر، يعني الأزرار بتمشي عليها هي.", done: () => P.selected() === red(), go: () => P.select(red().id) },
    { at: '#bar [aria-label="حذف"]', tap: true, big: "اضغط «حذف»", say: "تروح الغلطة، والباقي يلصق ببعضه لحاله.", done: () => !red(), go: () => P.delete([red().id]) },
    { at: "#view", start: () => app.play(when(4) - 1.7, when(4) + 2.6), big: "شف، راحت الغلطة!", say: "هذا هو القص، وهو أهم شي في المونتاج.", done: (t) => t > 3 && !app.player.playing, end: () => app.stop() },
    { start: () => { P.select(mains().at(-1).id); app.seek(P.duration() - 1.2); mem = mains().at(-1).dur; }, at: () => { const x = line.x_of(P.duration()); return at(x - 125, line.main_y, 155, 72); }, swipe: () => [line.x_of(P.duration()), line.x_of(P.duration()) - 62], big: "اسحب الطرف الأصفر لجوّا", say: "كذا تقصّر أي قطعة. ولو سحبته لبرا يرجع اللي انقص.", done: () => mains().at(-1).dur < mem - 0.25, go: () => { P.mark(); P.trim_anchored(mains().at(-1), false, -1); P.touch(); }, end: clear },
    { part: "النص", ...tab("text"), start: () => app.seek(2.2), big: "اضغط «النص»", say: "نكتب شي فوق الفيديو." },
    { at: "#sheet-body", big: "اختر شكل", say: "كل واحد بخط ولون مختلف، وتقدر تغيّرهم بعدين.", done: () => !!word(), go: () => { open("text"); $(".samples button").click(); } },
    { at: ".write", slim: true, btn: "", big: "اكتب أي شي، وبعدها اضغط «تم»", say: "", done: () => !$(".write") },
    { start: () => { const c = word() ?? P.add_text(2.2, { text: "هلا والله", size: 130, stroke: 24 }); P.select(c.id); app.seek(c.start + 0.6); mem = [c.x, c.y, c.scale, c.rot].join(); }, at: "#view", big: "حرّك النص بإصبعك", say: "حطه وين ما تبي. وبإصبعين تكبّره وتلفّه.", done: () => { const c = word(); return !c || [c.x, c.y, c.scale, c.rot].join() !== mem; }, go: () => app.edit("y", -0.28, [word()]), end: clear },
    { part: "المؤثرات", ...tab("fx"), big: "اضغط «المؤثرات»", say: "حركات تنحط على الصورة نفسها." },
    { at: "#sheet-body", big: "اختر مؤثر", say: "يبان على الفيديو على طول. و«الفلاتر» جنبه تغيّر الألوان بنفس الطريقة.", wait: 1700, done: () => mains().some((c) => c.fx), go: () => { open("fx"); $('[data-kind="fx"]:nth-child(2)').click(); } },
    { at: '#sheet-tools [aria-label="إغلاق القائمة"]', tap: true, big: "سكّر القائمة من هنا", say: "وترجع لك أزرار القص والشريط.", done: () => !panels.open, go: () => panels.hide() },
    { start: () => { clear(); app.seek(when(7) - 0.8); }, at: () => mains()[1] && at(line.x_of(mains()[1].start) - 20, line.main_y + 16, 40, 40), tap: true, big: "اضغط المربع الصغير", say: "تلقاه بين كل قطعتين، ومنه تحط انتقال بينهم.", done: () => panels.open === "trans", go: () => panels.show("trans") },
    { at: "#sheet-body", big: "اختر انتقال", say: "يشتغل قدامك أول ما تختاره.", wait: 2200, done: () => mains().some((c) => c.trans), go: () => { open("trans"); $('[data-kind="trans"]:nth-child(5)').click(); } },
    { part: "الصوت والذكي", ...tab("audio"), start: () => { app.stop(); clear(); app.seek(when(7) + 0.36); }, big: "اضغط «الصوت»", say: "فيه أصوات جاهزة: نطّة، زجاج ينكسر، تصفيق..." },
    { at: "#sheet-body", big: "ضيف صوت", say: "اضغط الاسم تسمعه، واضغط + وينحط عند الخط الأبيض.", wait: 900, done: () => P.of("audio").length > 0, go: () => app.add_sound("boing") },
    { ...tab("ai"), start: clear, big: "اضغط «الذكي»", say: "يختصر عليك أطول شغل في المونتاج." },
    { at: "#sheet-body", big: "حذف الصمت والكابشن", say: "فوق: يقص السكتات من كلامك. وتحت: كابشن يتحرك معه. جربهم على مقطع فيه صوتك.", done: () => !panels.open },
    { part: "التصدير", start: () => { clear(); mem = P._undo.length; }, at: '#top [aria-label="تراجع"]', tap: true, big: "غلطت؟ اضغط تراجع", say: "يرجّع آخر خطوة، وكل ضغطة ترجّع اللي قبلها.", done: () => P._undo.length < mem, go: () => P.undo() },
    { start: () => { mem = false; }, at: "#top .out", tap: true, big: "وآخر شي: التصدير", say: "يطلّع الفيديو جاهز بدون علامة مائية، وتحفظه في ألبومك.", wait: 700, done: () => { const d = $("dialog[open]"); mem ||= !!d; return mem && !d; } },
  ];
}
/** بعد الدرس: يوقف معه لين يضيف أول مقطع له */
const first = [
  { at: "#ratios", big: "اختر مقاس فيديوك", say: "الأصفر للشورت والتيك توك.", done: () => !$("#editor").hidden, go: () => $("#ratios button").click() },
  { at: "#empty", tap: true, big: "أضف فيديو أو صور", say: "من ألبومك، وابدأ منتج.", btn: "فهمت", done: () => P.clips.length > 0 || app.importing },
];

/** يمشي على الخطوات وحدة وحدة. يرجع true إذا خلّصها، وfalse إذا تخطّى، أو الخطأ اللي وقّفه */
function walk(steps, line) {
  return new Promise((finish) => {
    let chap;
    steps = steps.map((s) => ({ ...s, part: (chap = s.part ?? chap) }));
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, fingers = new Set();
    const ring = h("i.ring"), hand = h("i.hand"), flag = h("i.flag", {}, h("b", {}, "هنا")), safe = h("i.safe"), walls = [0, 1, 2, 3].map(() => h("i.wall", { onpointerdown: () => ring.animate([{ transform: "none" }, { transform: "scale(1.07)" }, { transform: "none" }], 260) }));
    const big = h("strong"), say = h("p"), part = h("small"), way = h("div.way", {}, Object.entries(PARTS).map(([k, c]) => h("u", { style: { "--c": c, "flex-grow": steps.filter((s) => s.part === k).length } })), h("b"));
    const mine = (f) => (e) => { const now = performance.now(); if (!e.detail || (now - t0 > 350 && (e.currentTarget.contains(down) || now - quiet > 1000))) f(); };  // الكلام يتحرك، فلا تنحسب ضغطة بدأت على شي ثاني. وقارئ الشاشة يضغط بدون لمس
    const go = button("", "", mine(() => { if (!s.go) return next(); s.go(); late = performance.now() + 1500; }), "main"), skip = h("button.skip", { type: "button", onclick: mine(() => end(false)) }, "تخطّي الشرح");
    const bubble = h("div.bubble", {}, h("div.card", {}, h("div", { "aria-live": "polite" }, big, say), steps.length > 5 && h("div.far", {}, part, way), h("div.acts", {}, go, skip)), h("img", { src: "img/cup.webp", alt: "" }), h("img.joy", { src: "img/cup-joy.webp", alt: "" }));
    const root = h("div", { id: "tour" }, safe, walls, ring, flag, hand, bubble), put = (e, x, y, w, t) => Object.assign(e.style, { left: x + "px", top: y + "px", width: Math.max(0, w) + "px", height: Math.max(0, t) + "px" });
    hand.innerHTML = HAND;
    let i = -1, s, hole = null, t0 = 0, ok = 0, late = 0, quiet = 0, down = null, id;

    const touch = (e) => { if (e.type === "pointerdown") { if (e.isPrimary) fingers.clear(); fingers.add(e.pointerId); down = e.target; } else fingers.delete(e.pointerId); quiet = performance.now(); };
    const key = (e) => { if (e.key === "Escape" && !$("dialog[open]")) end(false); };
    const end = (all) => {
      cancelAnimationFrame(id); root.remove();
      for (const n of ["pointerdown", "pointerup", "pointercancel"]) removeEventListener(n, touch, true);
      removeEventListener("keydown", key);
      finish(all);
    };
    const next = () => {
      s?.end?.();
      if (++i >= steps.length) return end(true);
      s = steps[i];
      t0 = performance.now(); ok = late = 0;
      const b = s.btn ?? (s.go ? "سوّها لي" : "التالي");
      go.lastChild.textContent = b; go.hidden = !b;
      root.classList.toggle("soft", !!s.soft); root.classList.toggle("slim", !!s.slim);
      part.textContent = s.part; way.style.setProperty("--p", (i / steps.length) * 100 + "%");
      s.start?.(end);
      if (typeof s.at === "string") $(s.at)?.scrollIntoView({ block: "nearest", inline: "center", behavior: calm ? "auto" : "smooth" });
    };
    const text = (e, v) => { v = typeof v === "function" ? v() : v; if (e.textContent !== v) e.textContent = v; };
    const frame = (now) => {
      id = requestAnimationFrame(frame);
      root.hidden = !!$("dialog[open]");  // نافذة التصدير تطلع فوق الدرس
      const done = !fingers.size && s.done((now - t0) / 1000);
      ok = done ? ok || now : 0;
      if ((ok && now - ok > (s.wait ?? 450)) || (late && now > late && !ok)) return next();
      if (root.hidden) return;
      root.classList.toggle("ok", !!ok);
      text(big, s.big); text(say, s.say);

      // البقعة: تمشي بنعومة وتلحق مكان الزر حتى لو القائمة تتحرك
      const o = root.getBoundingClientRect(), W = o.width, H = o.height, e = s.at && (typeof s.at === "string" ? $(s.at)?.getBoundingClientRect() : s.at()), to = e?.width ? [clamp(e.x - o.x - 4, 3, W), clamp(e.y - o.y - 4, 3, H), clamp(e.right - o.x + 4, 0, W - 3), clamp(e.bottom - o.y + 4, 0, H - 3)] : null;
      if (to) hole = hole && !calm ? hole.map((v, k) => (Math.abs(to[k] - v) < 0.5 ? to[k] : v + (to[k] - v) * 0.26)) : to;
      else if (!s.at) hole = null;
      ring.hidden = !hole; root.classList.toggle("blank", !hole);
      const [x0, y0, x1, y1] = hole ?? [0, H, 0, H], shut = ok || !hole;  // خلصت الخطوة: نقفل الشاشة لين تجي اللي بعدها
      put(walls[0], 0, 0, W, shut ? H : y0); put(walls[1], 0, y1, W, H - y1); put(walls[2], 0, y0, x0, y1 - y0); put(walls[3], x1, y0, W - x1, y1 - y0);
      if (hole) put(ring, x0, y0, x1 - x0, y1 - y0);

      // الكلام: فوق البقعة أو تحتها حسب الأوسع، وإذا الجوال بالعرض يصير جنبها
      const l = safe.offsetLeft, t = safe.offsetTop, r = l + safe.offsetWidth, b = t + safe.offsetHeight, w = bubble.offsetWidth, tall = bubble.offsetHeight;
      let x = (l + r - w) / 2, y = (t + b - tall) / 2, under = true;
      const [a0, b0, a1, b1] = to ?? hole ?? [0, 0, 0, 0];
      if (hole) {
        const gap = s.tap ? 64 : 12, up = b0 - gap - t, down = b - b1 - gap;
        x = clamp((a0 + a1 - w) / 2, l, r - w);
        under = down > up;
        if (s.slim) y = b - tall;
        else if (Math.max(up, down) >= tall) y = under ? b1 + gap : b0 - gap - tall;
        else { x = clamp(a0 - l > r - a1 ? a0 - 12 - w : a1 + 12, l, r - w); y = clamp((b0 + b1 - tall) / 2, t, b - tall); under = b1 + 70 < H; }
      }
      bubble.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;

      const c = line.c.getBoundingClientRect(), show = !ok && !fingers.size && now - Math.max(t0, quiet) > 500;
      flag.hidden = !s.flag;
      if (s.flag) { const f = clamp(line.x_of(s.flag()), 18, line.w - 18); put(flag, c.x - o.x + f, c.y - o.y + 2, 0, line.main_y + 72); }
      hand.hidden = !show || !(s.tap || s.swipe);
      hand.className = s.swipe ? "hand swipe" : "hand";
      if (s.swipe) { const [f, z] = s.swipe(); hand.style.transform = `translate(${c.x - o.x + f - 22}px, ${c.y - o.y + line.main_y + 30}px)`; hand.style.setProperty("--dx", z - f + "px"); }
      else if (hole) hand.style.transform = under ? `translate(${(x0 + x1) / 2 - 22}px, ${y1 - 4}px)` : `translate(${(x0 + x1) / 2 - 32}px, ${y0 - 60}px) rotate(180deg)`;
    };
    for (const n of ["pointerdown", "pointerup", "pointercancel"]) addEventListener(n, touch, true);
    addEventListener("keydown", key);
    $("#app").append(root);
    next();
    frame(performance.now());
    requestAnimationFrame(() => bubble.classList.add("on"));
  });
}

export async function lesson(line, home) {
  if (!$("#editor").hidden) await home();
  P.begin("practice", "مقطع التجربة", { x: 1080, y: 1920 });  // app.save ما يحفظ هذا المشروع
  app.enter();
  const r = await walk(practice(line), line);
  if (r !== true) {
    await home();
    if (r && (await dialog("ما وصل مقطع التجربة", [h("p", {}, "النت ضعيف أو مقطوع. تأكد منه وجرّب مرة ثانية."), h("small", {}, String(r.message ?? r))], [["جرّب مرة ثانية", "ok", "main"], ["رجوع", ""]]))) return lesson(line, home);
    return;
  }
  const tip = navigator.standalone === false ? "زر المشاركة في سفاري" : /Android/.test(navigator.userAgent) && !matchMedia("(display-mode: standalone)").matches ? "النقاط الثلاث في كروم" : "";
  const v = await dialog("صرت تعرف تمنتج!", [h("img.end", { src: "img/cup-joy.webp", alt: "" }), h("p", {}, "وأي زر تنساه تلقاه في «الشرح»، آخر زر تحت."), tip && h("p", {}, `وعشان يصير تطبيق في جوالك: ${tip}، ثم «إضافة إلى الشاشة الرئيسية».`)], [["ابدأ مشروعي", "mine", "main"], ["كمّل على مقطع التجربة", ""]]);
  if (v !== "mine") { P.file = String(Date.now()); return P.emit("changed"); }  // صار مشروع عادي وينحفظ
  await home();
  walk(first, line);
}
