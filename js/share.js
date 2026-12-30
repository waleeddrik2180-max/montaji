// نافذة التصدير، وحفظ الفيديو في الجوال
import { P } from "./project.js";
import { app } from "./app.js";
import { render, video_config, bitrate } from "./export.js";
import { fmt } from "./timeline.js";
import { h, button, chips, note, toast } from "./ui.js";

// داخل تطبيق كلود الحفظ يمر من عنده. نسأل من أول ما تفتح الصفحة لأن الرد يتأخر أحياناً
let saver;
const asked = (async () => { try { saver = await window.claude?.use?.("downloads"); } catch {} })();

const pick = { short: 1080, fps: 0 };
function modal(...kids) {
  const d = h("dialog", {}, kids);
  d.addEventListener("cancel", (e) => e.preventDefault());
  document.body.append(d); d.showModal();
  d.shut = () => { d.close(); d.remove(); };
  return d;
}
const mb = (b) => (b / 1048576 < 10 ? (b / 1048576).toFixed(1) : Math.round(b / 1048576)) + " ميقا";

export async function export_dialog() {
  if (P.duration() <= 0) return toast("أضف فيديو أو نص أول");
  if (P.clips.some((c) => P.info(c).busy)) return toast("انتظر ثواني، الملفات لسا تتجهز");
  if (P.clips.some((c) => P.info(c).missing)) return toast("فيه ملف مفقود. افتح «الملفات» واختره من جديد.");
  if (!globalThis.VideoEncoder) return toast("جوالك يحتاج تحديث للنظام عشان يصدّر الفيديو (آيفون 16.4 أو أحدث).");
  app.stop();
  pick.fps ||= P.fps;
  const size = note(""), tell = () => { size.textContent = `حجمه تقريباً ${mb(((bitrate(pick.short, pick.fps) * 0.8 + 192e3) / 8) * P.duration())}، بدون علامة مائية.`; };
  const d = modal(h("h2", {}, "تصدير الفيديو"), h("div.body", {}, h("span", {}, "الدقة"), chips(new Map([[720, "720p"], [1080, "1080p"], [2160, "4K"]]), pick.short, (k) => { pick.short = k; tell(); }, "seg"),
    h("span", {}, "اللقطات في الثانية"), chips(new Map([[30, "30"], [60, "60"]]), pick.fps, (k) => { pick.fps = k; tell(); }, "seg"), size),
  h("div.acts", {}, button("ابدأ التصدير", "export", async () => { d.shut(); await app.player.wake(); run(); }, "main"), button("رجوع", "", () => d.shut())));
  tell();
}

async function run() {
  const stop = new AbortController(), bar = h("progress", { max: 1 }), say = note("يبدأ..."), t0 = performance.now();
  const d = modal(h("h2", {}, "يصدّر الفيديو"), h("div.body", {}, bar, say, note("خل الشاشة مفتوحة لين يخلص.")), h("div.acts", {}, button("إلغاء", "", () => stop.abort())));
  let blob, bad;
  app.busy = true; app.saved || app.save();
  try {
    if (!(await video_config(pick.short, pick.fps))) throw Error("unsupported");
    app.stage.clear();
    blob = await render(app.stage, { ...pick, ctx: app.player.ctx, signal: stop.signal, tell: (p) => {
      bar.value = p;
      const gone = (performance.now() - t0) / 1000;
      say.textContent = `${Math.floor(p * 100)}%` + (gone > 2 && p > 0.02 ? `، باقي ${fmt((gone / p) * (1 - p))} تقريباً` : "");
    } });
  } catch (e) { bad = e; console.warn("تصدير", e); }
  app.busy = false; app.redraw(); app.emit("layout");
  d.shut();
  if (blob) return done(blob, (performance.now() - t0) / 1000);
  if (bad.message === "cancel") return toast("انلغى التصدير");
  const why = bad.message === "unsupported" ? (pick.short > 1080 || pick.fps > 30 ? "جوالك ما يقدر على هذي الدقة. جرب 1080p و30 لقطة." : "متصفحك ما يدعم تصدير الفيديو. حدّث نظام الجوال وجرب.") : "وقف التصدير قبل ما يخلص. سكّر البرامج الثانية وجرب مرة ثانية، أو نزّل الدقة.";
  const x = modal(h("h2", {}, "ما اكتمل"), h("div.body", {}, note(why)), h("div.acts", {}, button("جرب مرة ثانية", "export", () => { x.shut(); export_dialog(); }, "main"), button("إغلاق", "", () => x.shut())));
}

function done(blob, took) {
  const url = URL.createObjectURL(blob), name = (P.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "مونتاجي") + ".mp4";
  const save = button("احفظ الفيديو", "export", async () => {
    save.disabled = true;
    try { if (await save_file(blob, name, url)) toast("انحفظ الفيديو"); }
    catch (e) { if (e?.name !== "AbortError" && e?.code !== "declined") { console.warn("حفظ", e?.code, e); toast(e?.message === "locked" || /unavailable|disabled|removed|granted/.test(e?.code) ? "الحفظ مقفل في هذي الصفحة. افتح الرابط في سفاري أو في تطبيق كلود." : "ما انحفظ. جرب مرة ثانية."); } }
    save.disabled = false;
  }, "main");
  const d = modal(h("h2", {}, "جاهز!"), h("div.body", {}, h("video", { src: url, controls: true, playsinline: true, loop: true }), note(`${mb(blob.size)}، خلص في ${fmt(took)}`)), h("div.acts", {}, save, button("رجوع للمونتاج", "", () => { d.shut(); URL.revokeObjectURL(url); })));
}
/** تطبيق كلود، ثم قائمة المشاركة حقت الجوال (فيها «حفظ الفيديو»)، ثم تنزيل عادي */
async function save_file(blob, name, url) {
  if (window.claude?.use) {
    if (!saver) { toast("لحظة..."); await asked; }
    if (saver) { await saver.save({ filename: name, data: blob }); return true; }
  }
  const file = new File([blob], name, { type: "video/mp4" });
  if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return true; }
  if (self.origin === "null") throw Error("locked");  // صفحة مقفلة: التنزيل ينمنع بدون أي خبر
  const a = h("a", { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  return true;
}
