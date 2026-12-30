// قطع الواجهة الجاهزة
import { ICONS } from "./lists.js";

export function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split("."), e = document.createElement(name || "div");
  if (cls.length) e.className = cls.join(" ");
  for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") for (const s in v) e.style.setProperty(s, v[s]);
    else if (typeof v === "function" || k === "value" || k === "srcObject") e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...kids.flat(9).filter((x) => x != null && x !== false));
  return e;
}
const EXTRA = {
  search: "<circle cx='10.500' cy='10.500' r='6.500'/><path d='M15.500 15.500L21 21'/>",
  help: "<circle cx='12' cy='12' r='9.500'/><path d='M9.200 9.400a2.900 2.900 0 115.200 1.800c-.900.900-2.400 1.300-2.400 2.700M12 17.200v.100'/>",
  share: "<path d='M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2'/>",
  swipe: "<path d='M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4'/>", pinch: "<path d='M14 10l6-6M15 4h5v5M10 14l-6 6M4 15v5h5'/>",
  tap: "<circle cx='12' cy='12' r='3'/><circle cx='12' cy='12' r='8.500'/>", hold: "<circle cx='12' cy='12' r='3'/><path d='M12 3.500a8.500 8.500 0 018.500 8.500M12 20.500A8.500 8.500 0 013.500 12'/>", edge: "<path d='M3 6h12v12H3zM20 4v16'/>",
};
export function icon(name, px = 22) {
  const s = h("span.ic", { "aria-hidden": "true" });
  s.innerHTML = `<svg viewBox="0 0 24 24" width="${px}" height="${px}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${(ICONS[name] ?? EXTRA[name]).replace("fill='white'", "fill='currentColor'")}</svg>`;
  return s;
}
export const button = (text, ic, on, cls = "") => h("button.btn" + (cls && "." + cls), { type: "button", onclick: on }, ic && icon(ic), text && h("span", {}, text));
export const flat = (ic, label, on, cls = "") => h("button.flat" + (cls && "." + cls), { type: "button", "aria-label": label, onclick: on }, icon(ic));
export const also = (e, cls) => (e.classList.add(cls), e);
export const note = (t) => h("p.note", {}, t);
export const title = (t) => h("h3", {}, t);

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
export const pct = (v) => Math.round(v * 100) + "%", sec = (v) => +v.toFixed(2) + " ث", int = (v) => String(Math.round(v)), sign = (k) => (v) => (Math.round(v * k) > 0 ? "+" : "") + Math.round(v * k);

/** شريط قيمة: السحب من أي مكان فيه، والتعبئة تبدأ من القيمة الأصلية. اليمين أقل واليسار أكثر */
export function slider(label, value, lo, hi, step, show, on, def = lo) {
  const out = h("output"), bar = h("i"), dot = h("b"), track = h("div.track", {}, h("div.rail", {}, bar, dot));
  const row = h("div.slider", { role: "slider", tabindex: 0, "aria-label": label, "aria-valuemin": lo, "aria-valuemax": hi }, h("div.head", {}, h("span", {}, label), out), track);
  const at = (v) => ((v - lo) / (hi - lo)) * 100;
  const paint = () => {
    const a = at(value), z = at(clamp(def, lo, hi));
    bar.style.insetInlineStart = Math.min(a, z) + "%"; bar.style.width = Math.abs(a - z) + "%"; dot.style.insetInlineStart = a + "%";
    out.textContent = show(value);
    row.setAttribute("aria-valuenow", value); row.setAttribute("aria-valuetext", show(value));
  };
  const set = (v, done) => {
    v = clamp(+(Math.round((v - lo) / step) * step + lo).toFixed(4), lo, hi);
    if (v !== value) { value = v; paint(); on(v); }
    if (done) row.dispatchEvent(new Event("done"));
  };
  let from = null;
  track.addEventListener("pointerdown", (e) => { from = { x: e.clientX, v: value, w: track.clientWidth, moved: false }; track.setPointerCapture(e.pointerId); });
  track.addEventListener("pointermove", (e) => {
    if (!from) return;
    const d = from.x - e.clientX;
    if (!from.moved && Math.abs(d) < 4) return;
    from.moved = true;
    row.classList.add("on");
    set(from.v + (d / from.w) * (hi - lo));
  });
  const end = (e) => {
    if (from && !from.moved && e.type === "pointerup") { const r = track.getBoundingClientRect(); set(lo + ((r.right - e.clientX) / r.width) * (hi - lo), true); }
    from = null; row.classList.remove("on");
  };
  track.addEventListener("pointerup", end); track.addEventListener("pointercancel", end);
  row.addEventListener("keydown", (e) => { const d = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); set(value + d * step); } });
  row.set = (v) => { value = v; paint(); };
  paint();
  return row;
}

/** خيارات، واحد منها مختار. items: {مفتاح: اسم} */
export function chips(items, cur, on, cls = "") {
  const box = h("div.chips" + (cls && "." + cls), { role: "radiogroup" });
  for (const [k, t] of items instanceof Map ? items : Object.entries(items)) box.append(h("button", {
    type: "button", role: "radio", "aria-checked": String(k === cur), onclick: (e) => {
      for (const b of box.children) b.setAttribute("aria-checked", String(b === e.currentTarget));
      on(k);
    },
  }, t));
  if (cls === "row") requestAnimationFrame(() => box.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: "nearest", inline: "center" }));
  return box;
}
export function check(label, value, on) {
  const b = h("button.check", { type: "button", role: "switch", "aria-checked": String(!!value), onclick: () => { value = !value; b.setAttribute("aria-checked", String(value)); on(value); } }, h("span", {}, label), h("i"));
  return b;
}
const SWATCHES = ["ffffff", "000000", "ffc61a", "ff8a1f", "ff5a45", "e0321c", "ff7ab8", "8b5cf6", "1c5fd1", "62c6ff", "57e389", "0e6b52"];
export function color(label, value, on) {
  const pick = h("input", { type: "color", value: "#" + value.slice(0, 6), "aria-label": label + "، لون ثاني" }), row = h("div.swatches");
  const mark = () => { for (const b of row.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.c === value.slice(0, 6).toLowerCase())); pick.value = "#" + value.slice(0, 6); };
  const set = (c) => { value = c + (value.length > 6 ? value.slice(6) : ""); mark(); on(value); };
  row.append(h("label.any", { title: "لون ثاني" }, icon("plus", 18), pick), ...SWATCHES.map((c) => h("button", { type: "button", "data-c": c, "aria-label": "#" + c, style: { "--c": "#" + c }, onclick: () => set(c) })));
  pick.addEventListener("input", () => set(pick.value.slice(1)));
  mark();
  return h("div.color", {}, h("span", {}, label), row);
}

let timer;
export function toast(text) {
  const t = document.getElementById("toast");
  t.textContent = text; t.classList.add("on");
  clearTimeout(timer);
  timer = setTimeout(() => t.classList.remove("on"), 1800 + text.length * 45);
}
/** نافذة فوق الشاشة. الأزرار: [الاسم، القيمة، الشكل] */
export function dialog(head, body, buttons) {
  return new Promise((done) => {
    const d = h("dialog", { tabindex: -1, "aria-label": head, onclose: () => { d.remove(); done(d.returnValue || null); } }, h("h2", {}, head), body && h("div.body", {}, typeof body === "string" ? h("p", {}, body) : body),
      h("div.acts", {}, buttons.map(([t, v, cls]) => h("button.btn" + (cls ? "." + cls : ""), { type: "button", onclick: () => d.close(v) }, t))));
    d.addEventListener("click", (e) => { const r = d.getBoundingClientRect(); if (e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) d.close(""); });  // برا النافذة بس، مو حوافها
    document.body.append(d);
    d.showModal(); d.focus();
  });
}
/** كتابة نص: فوق الشاشة عشان كيبورد الجوال ما يغطيه */
export function write({ head, value, hint = "", lines = 1, live, done, ok = "تم" }) {
  const box = h(lines > 1 ? "textarea" : "input", { value, placeholder: hint, rows: lines, dir: "auto", "aria-label": head, enterkeyhint: lines > 1 ? "enter" : "done" });
  const end = (keep) => { if (!w.isConnected) return; w.remove(); box.blur(); window.scrollTo(0, 0); done?.(keep ? box.value : null); };
  const w = h("div.write", {}, h("div.bar", {}, h("strong", {}, head), h("button.btn.main", { type: "button", onclick: () => end(true) }, ok)), box);
  box.addEventListener("input", () => live?.(box.value));
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") end(false); if (e.key === "Enter" && lines === 1) end(true); });
  document.getElementById("app").append(w);
  box.focus();
  box.select();
  return end;
}
