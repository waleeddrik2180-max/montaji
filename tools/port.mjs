// ينقل قوائم مونتاجي وشيدره من مشروع الكمبيوتر، عشان النسختين يبقون نفس الشي: node tools/port.mjs
import fs from "node:fs"; import path from "node:path"; import { execFileSync } from "node:child_process";
const SRC = path.resolve(import.meta.dirname, "../../Montaji") + "/", OUT = path.resolve(import.meta.dirname, "..") + "/";
const read = (f) => fs.readFileSync(SRC + f, "utf8").replace(/\r/g, "");

/** قيمة ثابت من ملف قودت: من القوس الأول لين القوس اللي يقفله */
function grab(file, name) {
  const s = read(file), at = s.indexOf("const " + name + " :=");
  if (at < 0) throw Error(file + " ما فيه " + name);
  let i = s.indexOf("{", at), depth = 0, out = "", str = "";
  for (; i < s.length; i++) {
    const c = s[i];
    if (str) { out += c; if (c === "\\") out += s[++i]; else if (c === str) str = ""; continue; }
    if (c === "#") { while (s[i] !== "\n") i++; out += "\n"; continue; }
    if (c === '"' || c === "'") str = c;
    if ("{[(".includes(c)) depth++;
    if ("}])".includes(c)) depth--;
    out += c;
    if (!depth) break;
  }
  out = out.replace(/Vector3\.ONE/g, "[1,1,1]").replace(/Vector3\.ZERO/g, "[0,0,0]").replace(/Vector3\(([^)]*)\)/g, "[$1]");
  return JSON.stringify((0, eval)("(" + out + ")"));
}
const lists = [["scripts/fx.gd", "FX_GROUPS"], ["scripts/fx.gd", "TRANS"], ["scripts/fx.gd", "NEUTRAL"], ["scripts/fx.gd", "FILTER_GROUPS"], ["scripts/fx.gd", "ANIM_IN"], ["scripts/fx.gd", "LOOPS"], ["scripts/fx.gd", "ALSO"],
  ["scripts/text_layer.gd", "CAP_STYLES"], ["scripts/text_layer.gd", "FONTS_AR"], ["scripts/text_layer.gd", "FONTS_EN"], ["scripts/panels.gd", "PRESETS"], ["scripts/panels.gd", "CAPS"],
  ["scripts/voices.gd", "GROUPS", "VOICE_GROUPS"], ["scripts/voices.gd", "SFX_GROUPS"], ["scripts/project.gd", "LOOK"], ["scripts/ui.gd", "ICONS"]];
/** ارتفاع الخط فوق السطر وتحته بنفس حساب FreeType، عشان السطور تطلع بنفس المكان في كل جوال */
function metrics(file) {
  const b = fs.readFileSync(file), tab = {};
  for (let i = 0; i < b.readUInt16BE(4); i++) tab[b.toString("latin1", 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  const em = b.readUInt16BE(tab.head + 18), os = tab["OS/2"], typo = os && b.readUInt16BE(os + 62) & 128, at = typo ? os + 68 : tab.hhea + 4;
  return [b.readInt16BE(at) / em, -b.readInt16BE(at + 2) / em].map((x) => +x.toFixed(5));
}
const fonts = fs.readdirSync(SRC + "fonts").filter((f) => f.endsWith(".ttf"));
const METRICS = Object.fromEntries(fonts.map((f) => [f.replace(/(-Regular)?\.ttf$/, ""), metrics(SRC + "fonts/" + f)]));
fs.writeFileSync(OUT + "js/lists.js", "// مولّد من مشروع الكمبيوتر بـ tools/port.mjs، لا تعدله باليد\n" + lists.map(([f, n, as]) => `export const ${as ?? n} = ${grab(f, n)};`).join("\n") + `\nexport const METRICS = ${JSON.stringify(METRICS)};\n`);

// الشيدر: لغة قودت قريبة من GLSL. المؤثر والانتقال يصيرون ثوابت وقت التجميع عشان الجوال ما يحسب 84 مؤثر
let g = read("shaders/clip.gdshader").replace(/^shader_type.*\n|^render_mode.*\n/gm, "");
g = g.replace(/^uniform sampler2D (ty|tu|tv).*\n/gm, "").replace(/^uniform bool is_rgb.*\n/m, "").replace(/^uniform (int|bool) (fx|tr|key_on|backdrop)\b.*\n/gm, "");
g = g.replace(/^uniform (\w+) (\w+)\s*(?::[^;=]*)?(?:=[^;]*)?;/gm, "uniform $1 $2;");
g = g.replace(/(int|float) (\w+)\[(\d+)\] = \{([^}]*)\};/g, "$1 $2[$3] = $1[$3]($4);");
const a = g.indexOf("vec4 src(vec2 uv) {"), b = g.indexOf("\n}\n", a) + 3;
g = g.slice(0, a) + `vec4 src(vec2 uv) {
	if (flip) uv.x = 1.0 - uv.x;
	uv = crop.xy + clamp(uv, 0.0, 1.0) * crop.zw;
	// لقطات الجوال تنحفظ مقلوبة ومعها زاوية لفّها
	if (turn == 1) uv = vec2(uv.y, 1.0 - uv.x);
	else if (turn == 2) uv = 1.0 - uv;
	else if (turn == 3) uv = vec2(1.0 - uv.y, uv.x);
	vec2 full = vec2(textureSize(rgb, 0));
	float lod = log2(max((turn % 2 == 1 ? full.y : full.x) * crop.z / max(px.x, 1.0), 1.0));
	return textureLod(rgb, uv, min(lod, lods));
}
` + g.slice(b);
g = g.replace("void fragment() {", "void main() {").replace(/\bCOLOR = /, "outColor = ").replace(/\bUV\b/g, "vUV");
const frag = `precision highp float;
precision highp int;
precision highp sampler2D;
#define SCREEN_UV vec2(gl_FragCoord.x / view.x, 1.0 - gl_FragCoord.y / view.y)
in vec2 vUV;
out vec4 outColor;
uniform vec2 view;
uniform int turn;
uniform float lods;
` + g.trim() + "\n";
if (/\bUV\b|COLOR|hint|filter_/.test(frag.replace(/SCREEN_UV/g, ""))) throw Error("بقي شي من لغة قودت في الشيدر");
fs.writeFileSync(OUT + "js/clip.frag.js", "// مولّد من clip.gdshader بـ tools/port.mjs، لا تعدله باليد\nexport default " + JSON.stringify(frag).replace(/\\n/g, "\\n\\\n").replace(/`/g, "\\`") + ";\n");

for (const f of fonts) fs.copyFileSync(SRC + "fonts/" + f, OUT + "fonts/" + f.replace("-Regular", ""));
fs.cpSync(SRC + "bin/ir", OUT + "ir", { recursive: true });
const only = process.argv[2];
if (only !== "quick") {
  for (const f of fs.readdirSync(SRC + "bin/sfx")) execFileSync("ffmpeg", ["-v", "error", "-y", "-i", SRC + "bin/sfx/" + f, "-c:a", "libmp3lame", "-q:a", "3", "-map_metadata", "-1", OUT + "sfx/" + f.replace(".wav", ".mp3")]);
  // أيقونة الآيفون مليانة لين الحواف: هو يقص الزوايا، والشفاف يطلع أسود
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0xffc61a:s=180x180,format=rgb24", "-i", SRC + "icon.png", "-filter_complex", "[1]crop=iw*0.94:ih*0.94,scale=180:180:flags=lanczos[i];[0][i]overlay=format=rgb", "-frames:v", "1", "-update", "1", OUT + "img/icon-180.png"]);
  for (const n of [192, 512]) execFileSync("ffmpeg", ["-v", "error", "-y", "-i", SRC + "icon.png", "-vf", `scale=${n}:${n}:flags=lanczos`, OUT + `img/icon-${n}.png`]);
}
console.log("تم");
