// مولّد من clip.gdshader بـ tools/port.mjs، لا تعدله باليد
export default "precision highp float;\n\
precision highp int;\n\
precision highp sampler2D;\n\
#define SCREEN_UV vec2(gl_FragCoord.x / view.x, 1.0 - gl_FragCoord.y / view.y)\n\
in vec2 vUV;\n\
out vec4 outColor;\n\
uniform vec2 view;\n\
uniform int turn;\n\
uniform float lods;\n\
// شيدر واحد لكل لقطة: تحويل YUV، الفلتر، المؤثرات، الكروما، وأقنعة الانتقال.\n\
// رقم المؤثر fx ورقم الانتقال tr هو ترتيبه في قوائم fx.gd\n\
uniform sampler2D rgb;\n\
uniform vec2 px;\n\
uniform float asp;       // عرض اللقطة على طولها\n\
uniform float t;\n\
uniform float opacity;\n\
uniform bool flip;\n\
uniform vec4 crop;  // الجزء الظاهر من الأصل: بدايته ثم مقاسه\n\
// تعديل المستخدم\n\
uniform float bright;\n\
uniform float contrast;\n\
uniform float sat;\n\
uniform float temp;\n\
uniform float vig;\n\
uniform float sharp;\n\
// الفلتر، قيمه في Fx.FILTERS\n\
uniform float f_amt;\n\
uniform float f_bright;\n\
uniform float f_contrast;\n\
uniform float f_sat;\n\
uniform float f_vib;       // يقوي الألوان الباهتة بس\n\
uniform float f_temp;\n\
uniform float f_gamma;\n\
uniform float f_hue;\n\
uniform float f_fade;\n\
uniform float f_vig;\n\
uniform float f_grain;\n\
uniform float f_bleach;\n\
uniform float f_poster;\n\
uniform float f_solar;\n\
uniform float f_keep;     // لون واحد يبقى والباقي رمادي\n\
uniform float f_duo;\n\
uniform vec3 f_tint;\n\
uniform vec3 f_lo;   // لون يدخل على الظلال\n\
uniform vec3 f_hi;   // لون يدخل على الإضاءة\n\
uniform vec3 f_duo_a;\n\
uniform vec3 f_duo_b;\n\
uniform vec3 key_color;\n\
uniform float key_tol;\n\
uniform float amt;\n\
uniform float trp;         // تقدمه 0..1\n\
uniform bool tr_in;      // هل هذي اللقطة الداخلة\n\
\n\
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n\
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }\n\
mat2 rot(float a) { return mat2(vec2(cos(a), sin(a)), vec2(-sin(a), cos(a))); }\n\
vec3 rainbow(float x) { return clamp(abs(fract(x + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }\n\
vec3 screen(vec3 a, vec3 b) { return 1.0 - (1.0 - a) * (1.0 - clamp(b, 0.0, 1.0)); }\n\
\n\
float noise(vec2 p) {\n\
\tvec2 i = floor(p);\n\
\tvec2 f = fract(p);\n\
\tf = f * f * (3.0 - 2.0 * f);\n\
\treturn mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y);\n\
}\n\
\n\
float fbm(vec2 p) {\n\
\tfloat s = 0.0;\n\
\tfloat w = 0.5;\n\
\tfor (int i = 0; i < 4; i++) {\n\
\t\ts += w * noise(p);\n\
\t\tp = p * 2.03 + 17.3;\n\
\t\tw *= 0.5;\n\
\t}\n\
\treturn s;\n\
}\n\
\n\
vec4 src(vec2 uv) {\n\
\tif (flip) uv.x = 1.0 - uv.x;\n\
\tuv = crop.xy + clamp(uv, 0.0, 1.0) * crop.zw;\n\
\t// لقطات الجوال تنحفظ مقلوبة ومعها زاوية لفّها\n\
\tif (turn == 1) uv = vec2(uv.y, 1.0 - uv.x);\n\
\telse if (turn == 2) uv = 1.0 - uv;\n\
\telse if (turn == 3) uv = vec2(1.0 - uv.y, uv.x);\n\
\tvec2 full = vec2(textureSize(rgb, 0));\n\
\tfloat lod = log2(max((turn % 2 == 1 ? full.y : full.x) * crop.z / max(px.x, 1.0), 1.0));\n\
\treturn textureLod(rgb, uv, min(lod, lods));\n\
}\n\
\n\
vec4 blur(vec2 uv, float r) {\n\
\tvec4 s = vec4(0.0);\n\
\tfor (int i = 0; i < 40; i++) {\n\
\t\tfloat a = float(i) * 2.39996;\n\
\t\tfloat d = sqrt((float(i) + 0.5) / 40.0) * r;\n\
\t\ts += src(clamp(uv + vec2(cos(a), sin(a)) * d * vec2(1.0, asp), 0.002, 0.998));\n\
\t}\n\
\treturn s / 40.0;\n\
}\n\
\n\
vec4 streak(vec2 a, vec2 b) {    // متوسط اللون على خط\n\
\tvec4 s = vec4(0.0);\n\
\tfor (int i = 0; i < 24; i++) s += src(mix(a, b, (float(i) + 0.5) / 24.0));\n\
\treturn s / 24.0;\n\
}\n\
\n\
float edge(vec2 uv, vec2 e) {\n\
\tfloat a = lum(src(uv - e).rgb);\n\
\tfloat b = lum(src(uv + vec2(e.x, -e.y)).rgb);\n\
\tfloat c = lum(src(uv + vec2(-e.x, e.y)).rgb);\n\
\tfloat d = lum(src(uv + e).rgb);\n\
\treturn length(vec2(a + c - b - d, a + b - c - d));\n\
}\n\
\n\
float middle() {                 // إضاءة الصورة كلها، عشان الرسم يضبط حتى مع اللقطات المظلمة\n\
\tfloat s = 0.0;\n\
\tfor (int i = 0; i < 16; i++) s += lum(src((vec2(float(i % 4), float(i / 4)) + 0.5) / 4.0).rgb);\n\
\treturn s / 16.0;\n\
}\n\
\n\
vec3 oil(vec2 uv, vec2 e) {      // كوارا: يختار أهدى ربع حول النقطة\n\
\tvec3 best = vec3(0.0);\n\
\tfloat low = 9.0;\n\
\tfor (int q = 0; q < 4; q++) {\n\
\t\tvec2 s = vec2(q < 2 ? -1.0 : 1.0, q % 2 == 0 ? -1.0 : 1.0);\n\
\t\tvec3 m = vec3(0.0);\n\
\t\tvec3 m2 = vec3(0.0);\n\
\t\tfor (int i = 0; i < 16; i++) {\n\
\t\t\tvec3 x = src(uv + vec2(float(i % 4), float(i / 4)) * s * e).rgb;\n\
\t\t\tm += x;\n\
\t\t\tm2 += x * x;\n\
\t\t}\n\
\t\tm /= 16.0;\n\
\t\tm2 = abs(m2 / 16.0 - m * m);\n\
\t\tfloat v = m2.r + m2.g + m2.b;\n\
\t\tif (v < low) {\n\
\t\t\tlow = v;\n\
\t\t\tbest = m;\n\
\t\t}\n\
\t}\n\
\treturn best;\n\
}\n\
\n\
vec2 hex(vec2 q) {               // مركز أقرب سداسي\n\
\tvec2 s = vec2(1.0, 1.7320508);\n\
\tvec2 a = mod(q, s) - s * 0.5;\n\
\tvec2 b = mod(q - s * 0.5, s) - s * 0.5;\n\
\treturn q - (dot(a, a) < dot(b, b) ? a : b);\n\
}\n\
\n\
vec4 shard(vec2 q) {             // فورونوي: (مركز القطعة، بُعد أقرب شرخ، رقمها)\n\
\tvec2 i = floor(q);\n\
\tfloat d1 = 9.0;\n\
\tfloat d2 = 9.0;\n\
\tvec2 best = vec2(0.0);\n\
\tfor (int y = -1; y <= 1; y++) {\n\
\t\tfor (int x = -1; x <= 1; x++) {\n\
\t\t\tvec2 c = i + vec2(float(x), float(y));\n\
\t\t\tvec2 o = c + 0.5 + (vec2(h(c), h(c + 41.3)) - 0.5) * 0.9;\n\
\t\t\tfloat d = distance(q, o);\n\
\t\t\tif (d < d1) { d2 = d1; d1 = d; best = c; }\n\
\t\t\telse if (d < d2) d2 = d;\n\
\t\t}\n\
\t}\n\
\treturn vec4(best, d2 - d1, h(best + 7.7));\n\
}\n\
\n\
// جسيمات: يقسم الصورة خلايا، وفي كل خلية عنصر بمكان عشوائي. يرجع (البعد عنه، رقمين عشوائيين)\n\
vec4 cell(vec2 p, float z, vec2 v, float s) {\n\
\tvec2 q = p * z - v * t + s * 7.31;\n\
\tvec2 id = floor(q);\n\
\tvec2 o = vec2(h(id + s), h(id + s + 31.7)) - 0.5;\n\
\treturn vec4(fract(q) - 0.5 - o * 0.55, h(id + s + 5.1), h(id + s + 9.7));\n\
}\n\
\n\
float heart(vec2 q) {\n\
\tq.y = 0.25 - q.y;\n\
\tfloat b = dot(q, q) - 1.0;\n\
\treturn smoothstep(0.12, -0.12, b * b * b - q.x * q.x * q.y * q.y * q.y);\n\
}\n\
\n\
float star(vec2 q) {\n\
\tfloat w = abs(mod(atan(q.x, -q.y), 1.25664) - 0.62832) / 0.62832;\n\
\treturn smoothstep(0.0, -0.12, length(q) - mix(0.4, 1.0, w * w));\n\
}\n\
\n\
float glyph(vec2 p, int bits) {  // رسمة 3×5 مخزنة بالبتات\n\
\tif (min(p.x, p.y) < 0.0 || max(p.x, p.y) >= 1.0) return 0.0;\n\
\treturn float((bits >> (14 - (int(p.y * 5.0) * 3 + int(p.x * 3.0)))) & 1);\n\
}\n\
\n\
float clock(vec2 p, float s) {   // دقيقة:ثانية:لقطة\n\
\ts = max(s, 0.0);\n\
\tconst int G[11] = int[11]( 31599, 11415, 29671, 29647, 23497, 31183, 31215, 29257, 31727, 31695, 1040 );\n\
\tint i = int(floor(p.x));\n\
\tif (i < 0 || i > 7) return 0.0;\n\
\tint m = int(s / 60.0);\n\
\tint e = int(mod(s, 60.0));\n\
\tint f = int(fract(s) * 30.0);\n\
\tint v[8] = int[8]( m / 10 % 10, m % 10, 10, e / 10, e % 10, 10, f / 10, f % 10 );\n\
\treturn glyph(vec2(fract(p.x) * 1.35, p.y), G[v[i]]);\n\
}\n\
\n\
vec3 grade(vec3 c, vec2 uv) {\n\
\tvec3 o = c;\n\
\tc = pow(c, vec3(f_gamma)) * f_tint;\n\
\tc = (c - 0.5) * f_contrast + 0.5 + f_bright;\n\
\tc += vec3(f_temp, f_temp * 0.15, -f_temp) * 0.14;\n\
\tfloat l = lum(c);\n\
\tfloat s = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));\n\
\tc = mix(vec3(l), c, f_sat + f_vib * (1.0 - clamp(s * 1.4, 0.0, 1.0)));\n\
\tif (f_hue != 0.0) {\n\
\t\tvec3 k = vec3(0.57735);\n\
\t\tc = c * cos(f_hue) + cross(k, c) * sin(f_hue) + k * dot(k, c) * (1.0 - cos(f_hue));\n\
\t}\n\
\tif (f_keep >= 0.0) {\n\
\t\tfloat mn = min(o.r, min(o.g, o.b));\n\
\t\tfloat ch = max(o.r, max(o.g, o.b)) - mn;\n\
\t\tfloat near = smoothstep(0.6, 0.25, distance((o - mn) / max(ch, 0.001), rainbow(f_keep))) * smoothstep(0.18, 0.36, ch / max(ch + mn, 0.05));\n\
\t\tc = mix(vec3(l), c, near);\n\
\t}\n\
\tl = clamp(l, 0.0, 1.0);\n\
\tif (f_solar > 0.0) c = mix(c, 1.0 - abs(1.0 - 2.0 * clamp(c, 0.0, 1.0)), f_solar);\n\
\tif (f_bleach > 0.0) c = mix(c, l < 0.5 ? 2.0 * c * l : 1.0 - 2.0 * (1.0 - c) * (1.0 - l), f_bleach);\n\
\tc = mix(c, mix(f_duo_a, f_duo_b, smoothstep(0.0, 1.0, l)), f_duo);\n\
\tc += f_lo * (1.0 - l) * (1.0 - l) + f_hi * l * l;\n\
\tif (f_poster > 0.0) c = floor(clamp(c, 0.0, 1.0) * f_poster + 0.5) / f_poster;\n\
\tc = mix(c, c * 0.82 + 0.13, f_fade);\n\
\tc += (h(uv * 1.3 + fract(t * 1.7)) - 0.5) * f_grain;\n\
\tif (!backdrop) c *= 1.0 - f_vig * smoothstep(0.25, 0.8, length(uv - 0.5)) * 0.95;\n\
\treturn mix(o, clamp(c, 0.0, 1.0), f_amt);\n\
}\n\
\n\
void main() {\n\
\tvec2 uv = vUV;\n\
\tvec2 sc = SCREEN_UV;\n\
\tfloat fr = floor(t * 30.0);\n\
\tfloat a = amt;\n\
\tvec4 c;\n\
\tvec2 k = asp > 1.0 ? vec2(asp, 1.0) : vec2(1.0, 1.0 / asp);  // الجهة القصيرة = 1\n\
\tvec2 p = (vUV - 0.5) * k;\n\
\tfloat r = length(p);\n\
\tvec2 u = 1.0 / k;\n\
\tfloat beat = 0.0;\n\
\tfloat mask = 1.0;            // صفر = برا إطار الصورة\n\
\tfloat line = 0.0;            // خطوط الزجاج والخلايا\n\
\tfloat split = 0.0;\n\
\n\
\t// ---------- 1) تحريك وتشويه المكان ----------\n\
\tif (fx == 1) {\n\
\t\tfloat on = step(0.45, h(vec2(floor(t * 9.0), 7.0)));\n\
\t\tuv.x += on * (step(0.72, h(vec2(floor(uv.y * 14.0), fr))) * (h(vec2(floor(uv.y * 14.0), fr + 3.0)) - 0.5)) * a * 0.35;\n\
\t\tsplit = a * (0.006 + 0.022 * on);\n\
\t}\n\
\telse if (fx == 2) {\n\
\t\tuv.x += (h(vec2(floor(uv.y * 90.0), fr)) - 0.5) * a * 0.012 + a * 0.05 * smoothstep(0.96, 1.0, sin(uv.y * 3.0 + t * 1.7));\n\
\t\tsplit = a * 0.007;\n\
\t}\n\
\telse if (fx == 3) uv = (uv - 0.5) / (1.0 + a * 0.25 * pow(1.0 - fract(t * 2.0), 2.0)) + 0.5;\n\
\telse if (fx == 4) uv = (uv - 0.5) / (1.0 + a * 0.12) + 0.5 + (vec2(h(vec2(fr, 1.0)), h(vec2(fr, 2.0))) - 0.5) * a * 0.09;\n\
\telse if (fx == 6) { vec2 g = mix(160.0, 18.0, a) * k; uv = (floor(uv * g) + 0.5) / g; }\n\
\telse if (fx == 8) uv.x = uv.x < 0.5 ? uv.x : 1.0 - uv.x;\n\
\telse if (fx == 9) uv = (uv - 0.5) * (1.0 - a * 0.08) + 0.5 + vec2(sin(uv.y * 14.0 + t * 5.0), cos(uv.x * 12.0 + t * 4.0)) * a * 0.022;\n\
\telse if (fx == 11) split = a * 0.02;\n\
\telse if (fx == 16) {         // زلزال\n\
\t\tfloat q = a * pow(1.0 - fract(t * 0.8), 1.6);\n\
\t\tuv = rot((h(vec2(fr, 3.0)) - 0.5) * q * 0.22) * p * u / (1.0 + a * 0.24) + 0.5 + (vec2(h(vec2(fr, 1.0)), h(vec2(fr, 2.0))) - 0.5) * q * vec2(0.08, 0.17);\n\
\t}\n\
\telse if (fx == 17) {         // نبض قلب: دقتين ورا بعض\n\
\t\tfloat q = fract(t * 1.1);\n\
\t\tbeat = exp(-q * 11.0) + 0.7 * step(0.24, q) * exp(-(q - 0.24) * 11.0);\n\
\t\tuv = (uv - 0.5) / (1.0 + a * 0.2 * beat) + 0.5;\n\
\t}\n\
\telse if (fx == 18) uv = rot(a * 0.13 * sin(t * 2.4)) * p * u / (1.0 + a * 0.24) + 0.5;\n\
\telse if (fx == 20) uv = (uv - 0.5) / (1.0 + a * 0.32 * floor(mod(t * 2.5, 3.0))) + 0.5;\n\
\telse if (fx == 21) {         // شاشة قديمة\n\
\t\tuv = p * (1.0 + a * 0.35 * r * r) * u * (1.0 - a * 0.04) + 0.5;\n\
\t\tvec2 q = abs(uv - 0.5);\n\
\t\tmask = smoothstep(0.5, 0.49, max(q.x, q.y));\n\
\t\tsplit = a * 0.003;\n\
\t}\n\
\telse if (fx == 22) { float n = mix(110.0, 34.0, a); uv = (floor(p * n) + 0.5) / n * u + 0.5; }\n\
\telse if (fx == 24) {         // مكعبات مكسورة\n\
\t\tfloat tick = floor(t * 7.0);\n\
\t\tvec2 g = floor(p * (h(vec2(tick, 1.0)) > 0.5 ? 6.0 : 11.0));\n\
\t\tfloat on = step(1.0 - a * 0.5, h(g + tick * 3.7));\n\
\t\tuv += on * (vec2(h(g + tick), h(g + tick + 9.0)) - 0.5) * 0.3;\n\
\t\tsplit = on * 0.03;\n\
\t}\n\
\telse if (fx == 25) uv.x += (h(vec2(floor(uv.y * 160.0), fr)) - 0.5) * a * 0.05;\n\
\telse if (fx == 26) {         // تدحرج الصورة\n\
\t\tfloat q = fract(t * 0.45);\n\
\t\tuv.y = fract(uv.y + smoothstep(0.35, 0.95, q) * (0.35 + 0.65 * step(0.35, a)));\n\
\t\tmask = smoothstep(0.0, 0.012, uv.y) * smoothstep(1.0, 0.95, uv.y);\n\
\t\tuv.x += (h(vec2(floor(uv.y * 70.0), fr)) - 0.5) * a * 0.02;\n\
\t}\n\
\telse if (fx == 27) { uv.x += (h(vec2(floor(uv.y * 40.0), floor(t * 12.0))) - 0.5) * a * 0.03 * step(0.8, h(vec2(floor(t * 6.0), 2.0))); }\n\
\telse if (fx == 30) uv = p * (1.0 + 0.22 * r * r) * u * 0.95 + 0.5;\n\
\telse if (fx == 31) { float n = mix(150.0, 64.0, a); uv = (floor(p * n) + 0.5) / n * u + 0.5; }\n\
\telse if (fx == 32) uv.y = uv.y < 0.5 ? uv.y : 1.0 - uv.y;\n\
\telse if (fx == 33) uv = 0.5 - abs(uv - 0.5) * mix(1.0, 0.7, a);\n\
\telse if (fx == 34) {         // كاليدوسكوب\n\
\t\tfloat n = 6.28319 / floor(mix(4.0, 12.0, a));\n\
\t\tfloat g = abs(mod(atan(p.y, p.x) + t * 0.25, n) - n * 0.5) + t * 0.12;\n\
\t\tuv = 1.0 - abs(mod(vec2(cos(g), sin(g)) * r * 0.9 * u + 0.5, 2.0) - 1.0);\n\
\t}\n\
\telse if (fx == 35) uv = p * (1.0 - a * 0.72 * (1.0 - smoothstep(0.0, 0.72, r))) * u + 0.5;\n\
\telse if (fx == 36) uv = p * (1.0 + a * 1.1 * (1.0 - smoothstep(0.0, 0.55, r)) * (0.75 + 0.25 * sin(t * 2.5))) * u + 0.5;\n\
\telse if (fx == 37) uv = rot(a * 5.5 * sin(t * 0.9) * pow(max(0.0, 1.0 - r / 0.75), 2.0)) * p * u + 0.5;\n\
\telse if (fx == 38) uv += p / max(r, 0.001) * u * sin(r * 42.0 - t * 9.0) * a * 0.022 * smoothstep(0.0, 0.08, r);\n\
\telse if (fx == 39) {         // بحيرة\n\
\t\tfloat y0 = mix(0.78, 0.5, a);\n\
\t\tif (uv.y > y0) {\n\
\t\t\tfloat q = (uv.y - y0) / (1.0 - y0);\n\
\t\t\tline = 1.0 - q * 0.5;\n\
\t\t\tuv.y = y0 - (uv.y - y0) * 0.95 + sin(uv.y * 130.0 / (1.0 + q * 2.0) + t * 4.0) * 0.006 * (0.4 + q);\n\
\t\t\tuv.x += sin(uv.y * 60.0 + t * 3.0) * 0.007 * q;\n\
\t\t}\n\
\t}\n\
\telse if (fx == 40) { vec2 g = floor(p * 260.0); uv += (vec2(h(g), h(g + 7.0)) - 0.5) * a * 0.075 * u; }\n\
\telse if (fx == 41) uv = fract(uv * floor(mix(2.0, 5.9, a * a)));\n\
\telse if (fx == 42) {\n\
\t\tfloat n = mix(46.0, 12.0, a);\n\
\t\tvec2 q = hex(p * n);\n\
\t\tvec2 g = abs(p * n - q);\n\
\t\tline = smoothstep(0.42, 0.5, max(dot(g, vec2(0.5, 0.8660254)), g.x));\n\
\t\tuv = q / n * u + 0.5;\n\
\t}\n\
\telse if (fx == 45) {         // كوكب صغير\n\
\t\tvec2 q = rot(t * 0.15) * p;\n\
\t\tuv = vec2(abs(atan(q.x, q.y) / 3.14159), 1.0 - pow(r / 0.75, mix(0.9, 0.45, a)) * 0.98);\n\
\t}\n\
\telse if (fx == 46) uv += vec2(noise(vec2(uv.x * 14.0, uv.y * 26.0 + t * 5.0)) - 0.5, noise(vec2(uv.x * 18.0 + 9.0, uv.y * 20.0 + t * 4.0)) - 0.5) * vec2(0.05, 0.02) * a;\n\
\telse if (fx == 47) { float g = fract(p.x * mix(34.0, 12.0, a)); line = g; uv.x += (g - 0.5) * a * 0.16 * u.x; }\n\
\telse if (fx == 48) {         // زجاج مكسور\n\
\t\tvec4 s = shard(p * mix(3.0, 6.5, a) + 3.3);\n\
\t\tuv += (vec2(h(s.xy + 1.0), h(s.xy + 2.0)) - 0.5) * a * 0.16 * u;\n\
\t\tline = smoothstep(0.045, 0.0, s.z) + (s.w - 0.5) * 0.25;\n\
\t}\n\
\telse if (fx == 49) {         // صورة داخل صورة\n\
\t\tfloat z = mix(0.8, 0.55, a);\n\
\t\tfloat g = exp2(fract(t * 0.35) * log2(1.0 / z));\n\
\t\tvec2 q = (uv - 0.5) / g;\n\
\t\tfor (int i = 0; i < 9; i++) {\n\
\t\t\tif (max(abs(q.x), abs(q.y)) < 0.5 * z) q /= z;\n\
\t\t}\n\
\t\tline = smoothstep(0.482, 0.492, max(abs(q.x), abs(q.y)));\n\
\t\tuv = q + 0.5;\n\
\t}\n\
\telse if (fx == 71) uv += vec2(sin(uv.y * 9.0 + t * 1.6), cos(uv.x * 8.0 + t * 1.3)) * a * 0.012;\n\
\telse if (fx == 74) {         // صورة فورية\n\
\t\tvec2 q = p / (k * 0.5);\n\
\t\tvec2 lo = vec2(-1.0) + 0.16 / k;\n\
\t\tvec2 hi = vec2(1.0) - vec2(0.16, 0.46) / k;\n\
\t\tuv = (q - lo) / (hi - lo);\n\
\t\tmask = step(max(abs(uv.x - 0.5), abs(uv.y - 0.5)), 0.5);\n\
\t\tvec2 f = k * (hi - lo);  // نقص الأطراف بدل ما تنضغط الصورة\n\
\t\tuv = (uv - 0.5) * vec2(min(1.0, f.x / f.y / asp), min(1.0, f.y / f.x * asp)) + 0.5;\n\
\t}\n\
\telse if (fx == 83) {         // شريط 8 ملم\n\
\t\tvec2 q = abs(p + vec2(0.0, (h(vec2(floor(t * 16.0), 1.0)) - 0.5) * 0.008)) - k * 0.5 + vec2(0.11, 0.05);\n\
\t\tmask = smoothstep(0.005, -0.005, length(max(q, 0.0)) - 0.05);\n\
\t\tuv += (vec2(h(vec2(floor(t * 16.0), 4.0)), h(vec2(floor(t * 16.0), 5.0))) - 0.5) * a * 0.014;\n\
\t}\n\
\tif (tr == 9) { float q = 1.0 - abs(trp * 2.0 - 1.0); split += q * 0.05; uv.x += q * (h(vec2(floor(uv.y * 18.0), fr)) - 0.5) * 0.3; }\n\
\telse if (tr == 23) { vec2 g = mix(400.0, 12.0, 1.0 - abs(trp * 2.0 - 1.0)) * k; uv = (floor(uv * g) + 0.5) / g; }\n\
\telse if (tr == 26) uv += p / max(r, 0.001) * u * sin(r * 34.0 - trp * 22.0) * 0.05 * (1.0 - abs(trp * 2.0 - 1.0));\n\
\n\
\t// ---------- 2) قراءة اللون ----------\n\
\tif (backdrop) {\n\
\t\tc = blur(uv, 0.07);\n\
\t\tc.rgb *= 0.55;\n\
\t}\n\
\telse if (fx == 5) c = blur(uv, a * 0.06);\n\
\telse if (fx == 13) c = streak(uv, (uv - 0.5) * (1.0 - a * 0.55 * smoothstep(0.02, 0.5, r)) + 0.5);\n\
\telse if (fx == 14) {\n\
\t\tc = vec4(0.0);\n\
\t\tfor (int i = 0; i < 24; i++) c += src(rot((float(i) / 23.0 - 0.5) * a * 0.55 * smoothstep(0.05, 0.4, r)) * p * u + 0.5);\n\
\t\tc /= 24.0;\n\
\t}\n\
\telse if (fx == 15) {\n\
\t\tfloat w = a * (0.09 + 0.05 * sin(t * 5.0));\n\
\t\tc = mix(streak(uv - vec2(w, 0.0), uv + vec2(w, 0.0)), src(uv), smoothstep(0.3, 0.0, abs(p.y)) * 0.35);\n\
\t}\n\
\telse if (fx == 19) {\n\
\t\tvec2 o = vec2(sin(t * 1.7), cos(t * 1.3) * 0.4) * a * 0.11;\n\
\t\tc = src(uv);\n\
\t\tc.rgb = max(c.rgb * 0.8, max(src(uv + o).rgb * vec3(0.5, 0.75, 1.0), src(uv - o * 1.4).rgb * vec3(1.0, 0.55, 0.8)) * 0.8);\n\
\t}\n\
\telse if (fx == 43) { c = blur(uv, a * 0.045 * smoothstep(0.06, 0.4, abs(vUV.y - 0.55))); c.rgb = mix(vec3(lum(c.rgb)), c.rgb, 1.0 + a * 0.6); }\n\
\telse if (fx == 44) c = blur(uv, a * 0.05 * smoothstep(0.16, 0.45, r));\n\
\telse if (fx == 79) c = vec4(oil(uv + (vec2(noise(p * 34.0), noise(p * 34.0 + 9.0)) - 0.5) * 0.012 * a * u, mix(0.002, 0.0095, a) * u), 1.0);\n\
\telse if (tr == 10) c = blur(uv, (1.0 - abs(trp * 2.0 - 1.0)) * 0.08);\n\
\telse if (tr == 24) { float q = 0.16 * (1.0 - abs(trp * 2.0 - 1.0)); c = streak(uv - vec2(q, 0.0), uv + vec2(q, 0.0)); }\n\
\telse {\n\
\t\tc = src(uv);\n\
\t\tif (split > 0.0) { c.r = src(uv + vec2(split, 0.0)).r; c.b = src(uv - vec2(split, 0.0)).b; }\n\
\t\tif (sharp > 0.0) {\n\
\t\t\tvec2 e = 1.2 / px;\n\
\t\t\tvec3 n = src(uv + vec2(e.x, 0.0)).rgb + src(uv - vec2(e.x, 0.0)).rgb + src(uv + vec2(0.0, e.y)).rgb + src(uv - vec2(0.0, e.y)).rgb;\n\
\t\t\tc.rgb = clamp(c.rgb + (c.rgb - n * 0.25) * sharp * 2.5, 0.0, 1.0);\n\
\t\t}\n\
\t\tif (fx == 12) c.rgb += max(blur(uv, 0.03 + a * 0.02).rgb - 0.45, 0.0) * a * 1.8;\n\
\t}\n\
\tif (key_on) {\n\
\t\tvec3 g = key_color;\n\
\t\tfloat ky = dot(g, vec3(0.299, 0.587, 0.114));\n\
\t\tfloat cy = dot(c.rgb, vec3(0.299, 0.587, 0.114));\n\
\t\tfloat d = distance(vec2(c.r - cy, c.b - cy), vec2(g.r - ky, g.b - ky));\n\
\t\tc.a *= smoothstep(key_tol, key_tol + 0.12, d);\n\
\t\tc.g = min(c.g, max(c.r, c.b) + 0.08);  // إزالة انعكاس الأخضر\n\
\t}\n\
\n\
\t// ---------- 3) الفلتر ثم تعديل المستخدم ----------\n\
\tvec3 col = f_amt > 0.0 ? grade(clamp(c.rgb, 0.0, 1.0), vUV) : c.rgb;\n\
\tcol = (col - 0.5) * contrast + 0.5 + bright;\n\
\tcol += vec3(temp, temp * 0.15, -temp) * 0.14;\n\
\tcol = mix(vec3(lum(col)), col, sat);\n\
\tcol *= 1.0 - vig * smoothstep(0.25, 0.8, length(vUV - 0.5)) * 0.95;\n\
\n\
\t// ---------- 4) لون المؤثر والطبقات فوق الصورة ----------\n\
\tif (fx > 0 && fx != 5) {\n\
\t\tcol = max(col, 0.0);\n\
\t\tfloat l = clamp(lum(col), 0.0, 1.0);\n\
\t\tfloat gr = h(floor(p * 420.0) + fract(t) * 91.0);\n\
\t\tif (fx == 2) { col *= 0.92 + 0.08 * sin(vUV.y * px.y * 1.6); col += (h(vUV + fract(t)) - 0.5) * a * 0.22; }\n\
\t\telse if (fx == 7) {\n\
\t\t\tcol = mix(col, vec3(l * 1.08, l * 0.9, l * 0.68), a);\n\
\t\t\tcol += (h(vUV * 1.3 + fract(t * 1.7)) - 0.5) * a * 0.3;\n\
\t\t\tcol *= 1.0 - a * 0.7 * step(0.9985, h(vec2(floor(vUV.x * 420.0), floor(t * 12.0))));\n\
\t\t\tcol *= 0.94 + 0.06 * h(vec2(fr, 5.0));\n\
\t\t}\n\
\t\telse if (fx == 10) col = mix(col, vec3(1.0), a * pow(max(0.0, 1.0 - fract(t * 1.5) * 4.0), 2.0));\n\
\t\telse if (fx == 17) col = mix(col, col * vec3(1.2, 0.2, 0.2), a * (0.35 + beat) * smoothstep(0.2, 0.7, r));\n\
\t\telse if (fx == 21) {\n\
\t\t\tcol *= 1.0 - a * 0.42 * (0.5 + 0.5 * cos(uv.y * k.y * 1130.0));\n\
\t\t\tcol *= mix(vec3(1.0), 0.75 + 0.75 * rainbow(p.x * 90.0), a * 0.35) * (1.0 + a * 0.35);\n\
\t\t\tcol *= 1.0 - a * 0.6 * smoothstep(0.35, 0.95, r) + 0.03 * sin(t * 50.0);\n\
\t\t}\n\
\t\telse if (fx == 22) col *= 1.75 * smoothstep(0.5, 0.3, length(fract(p * mix(110.0, 34.0, a)) - 0.5)) + 0.05;\n\
\t\telse if (fx == 23) {     // ماتركس\n\
\t\t\tvec2 g = p * vec2(34.0, 22.0);\n\
\t\t\tvec2 id = floor(g);\n\
\t\t\tfloat q = fract(id.y / 24.0 - t * (0.25 + h(vec2(id.x, 3.0)) * 0.45) + h(vec2(id.x, 8.0)));\n\
\t\t\tfloat b = pow(q, 7.0);\n\
\t\t\tfloat ch = glyph((fract(g) - 0.15) / 0.7, int(h(id + floor(t * 5.0 * h(id.yx))) * 32767.0));\n\
\t\t\tcol = mix(col, vec3(0.05, 0.85, 0.3) * l * 0.85, a) + mix(vec3(0.05, 1.0, 0.35), vec3(0.85, 1.0, 0.9), step(0.965, q)) * ch * b * a * 1.5;\n\
\t\t}\n\
\t\telse if (fx == 25) {\n\
\t\t\tfloat g = h(floor(p * 300.0) + fr);\n\
\t\t\tcol = mix(col, vec3(g), a * (0.35 + 0.5 * step(0.8, noise(vec2(uv.y * 6.0 - t * 3.0, fr * 0.2)))));\n\
\t\t}\n\
\t\telse if (fx == 27) {     // هولوقرام\n\
\t\t\tfloat e = edge(uv, 0.003 * u);\n\
\t\t\tvec3 g = vec3(0.15, 0.8, 1.0) * (l * 0.9 + e * 1.6) * (0.72 + 0.28 * sin(p.y * 520.0 + t * 12.0));\n\
\t\t\tg += vec3(0.1, 0.5, 0.7) * smoothstep(0.06, 0.0, abs(fract(p.y * 0.7 - t * 0.35) - 0.5));\n\
\t\t\tcol = mix(col, g * (0.93 + 0.07 * h(vec2(fr, 2.0))), min(1.0, a * 1.4));\n\
\t\t}\n\
\t\telse if (fx == 28) {     // حرارية\n\
\t\t\tvec3 g = mix(vec3(0.02, 0.0, 0.25), vec3(0.45, 0.0, 0.65), smoothstep(0.0, 0.25, l));\n\
\t\t\tg = mix(g, vec3(0.95, 0.15, 0.1), smoothstep(0.2, 0.48, l));\n\
\t\t\tg = mix(g, vec3(1.0, 0.8, 0.05), smoothstep(0.45, 0.72, l));\n\
\t\t\tcol = mix(col, mix(g, vec3(1.0), smoothstep(0.72, 1.0, l)), min(1.0, a * 1.6));\n\
\t\t}\n\
\t\telse if (fx == 29) {     // رؤية ليلية\n\
\t\t\tvec3 g = vec3(0.12, 1.0, 0.25) * (pow(l, 0.75) * 1.15 + (gr - 0.5) * 0.3) * (0.9 + 0.1 * sin(p.y * 600.0));\n\
\t\t\tcol = mix(col, g, min(1.0, a * 1.6)) * smoothstep(0.62 + 0.3 * (1.0 - a), 0.4, r * min(1.0, 0.75 * max(k.x, k.y)));\n\
\t\t}\n\
\t\telse if (fx == 30) {     // كاميرا مراقبة\n\
\t\t\tcol = mix(col, vec3(l) * vec3(0.86, 1.0, 0.92), a) + (gr - 0.5) * a * 0.16;\n\
\t\t\tcol *= 1.0 - a * 0.18 * step(0.5, fract(p.y * 120.0));\n\
\t\t\tvec2 q = (p + k * 0.5 - 0.05) / vec2(0.034, 0.048);\n\
\t\t\tfloat g = clock(q, t + 754.0);\n\
\t\t\tvec2 q2 = (p - vec2(k.x, -k.y) * 0.5 + vec2(0.19, -0.05)) / vec2(0.034, 0.048);\n\
\t\t\tint id = int(floor(q2.x));\n\
\t\t\tif (id >= 0 && id < 4) g += glyph(vec2(fract(q2.x) * 1.35, q2.y), id == 0 ? 31015 : (id == 1 ? 31725 : (id == 2 ? 24557 : 11415)));\n\
\t\t\tcol = mix(col, vec3(1.0), g * 0.9);\n\
\t\t}\n\
\t\telse if (fx == 31) {     // لعبة قديمة: أربع درجات أخضر\n\
\t\t\tivec2 g = ivec2(floor((p + 9.0) * mix(150.0, 64.0, a)));\n\
\t\t\tfloat q = (float((g.x * 2 + g.y * 3) % 4) + 0.5) / 4.0 - 0.5;\n\
\t\t\tfloat s = clamp(floor((l * 1.1 + q * 0.22) * 4.0), 0.0, 3.0);\n\
\t\t\tcol = s < 1.0 ? vec3(0.06, 0.22, 0.06) : (s < 2.0 ? vec3(0.19, 0.38, 0.19) : (s < 3.0 ? vec3(0.55, 0.67, 0.06) : vec3(0.76, 0.86, 0.25)));\n\
\t\t}\n\
\t\telse if (fx == 39) col = mix(col, col * vec3(0.55, 0.75, 0.9), line * 0.75);\n\
\t\telse if (fx == 42) col *= 1.0 - line * 0.55;\n\
\t\telse if (fx == 47) col *= 1.0 + a * (0.42 * smoothstep(0.75, 1.0, line) - 0.35 * smoothstep(0.25, 0.0, line));\n\
\t\telse if (fx == 48 || fx == 49) col = mix(col, fx == 49 ? vec3(0.02) : vec3(1.0), clamp(line, 0.0, 1.0) * (fx == 49 ? 0.85 : 0.6)) * (1.0 + min(line, 0.0) * a);\n\
\t\telse if (fx == 50) {     // تسرب ضوء\n\
\t\t\tvec2 o = vec2(0.5 * k.x + 0.05 * sin(t * 0.9), 0.35 * k.y * sin(t * 0.6));\n\
\t\t\tvec3 g = vec3(1.0, 0.35, 0.08) * smoothstep(0.75, 0.0, length((p - o) * vec2(1.0, 0.6)));\n\
\t\t\tg += vec3(1.0, 0.75, 0.2) * smoothstep(0.42, 0.0, length((p - o * vec2(1.0, 0.8)) * vec2(1.2, 0.7)));\n\
\t\t\tg += vec3(0.9, 0.15, 0.4) * smoothstep(0.5, 0.0, length(p + o * vec2(1.0, 0.9))) * 0.7;\n\
\t\t\tg *= a * 1.35 * (0.8 + 0.2 * sin(t * 2.3));\n\
\t\t\tcol = screen(col, g) * mix(vec3(1.0), vec3(1.0, 0.78, 0.55), clamp(lum(g), 0.0, 1.0) * 0.7);  // عشان يبان حتى على الصور الفاتحة\n\
\t\t}\n\
\t\telse if (fx == 51) {     // أشعة شمس\n\
\t\t\tvec2 q = p + vec2(0.55 * k.x, 0.62 * k.y);\n\
\t\t\tfloat g = atan(q.y, q.x);\n\
\t\t\tfloat s = (0.35 + 0.65 * noise(vec2(g * 14.0 + t * 0.35, 1.0))) * noise(vec2(g * 34.0 - t * 0.25, 4.0));\n\
\t\t\tcol = screen(col * (1.0 - a * 0.12), vec3(1.0, 0.83, 0.5) * (s * 1.7 * smoothstep(1.9, 0.1, length(q)) + smoothstep(0.7, 0.0, length(q)) * 0.7) * a);\n\
\t\t}\n\
\t\telse if (fx == 52) {     // لمعان\n\
\t\t\tfor (int i = 0; i < 3; i++) {\n\
\t\t\t\tvec4 q = cell(p, 4.0 + float(i) * 3.0, vec2(0.0), float(i) + 1.0);\n\
\t\t\t\tfloat g = pow(max(0.0, sin(t * (1.5 + q.z * 2.0) + q.w * 40.0)), 5.0);\n\
\t\t\t\tvec2 s = abs(q.xy);\n\
\t\t\t\tcol += vec3(1.0, 0.95, 0.78) * g * a * 1.8 * (0.0022 / (s.x * s.y * 6.0 + dot(s, s) * 0.35 + 0.0012)) * smoothstep(0.4, 0.05, max(s.x, s.y));\n\
\t\t\t}\n\
\t\t}\n\
\t\telse if (fx == 53) {     // دوائر ضوء\n\
\t\t\tfor (int i = 0; i < 4; i++) {\n\
\t\t\t\tvec4 q = cell(p, 2.2 + float(i) * 1.1, vec2(0.1, -0.16 - 0.05 * float(i)), float(i) + 2.0);\n\
\t\t\t\tfloat d = length(q.xy) - 0.1 - q.z * 0.13;\n\
\t\t\t\tcol = screen(col, mix(vec3(1.0, 0.6, 0.2), mix(vec3(1.0, 0.35, 0.6), vec3(0.35, 0.7, 1.0), step(0.6, q.w)), q.w) * smoothstep(0.012, -0.012, d) * (0.5 + 0.5 * smoothstep(-0.05, 0.0, d)) * a * 0.62 * step(0.3, q.z));\n\
\t\t\t}\n\
\t\t}\n\
\t\telse if (fx == 54) col = screen(col, rainbow(p.x * 0.6 + p.y * 0.8 + t * 0.12) * a * 0.62 * (0.55 + 0.45 * sin(p.x * 2.0 - p.y * 3.0 + t)));\n\
\t\telse if (fx == 55) {     // حواف نيون\n\
\t\t\tfloat e = edge(uv, 0.0028 * u) + 0.6 * edge(uv, 0.006 * u);\n\
\t\t\tcol = mix(col, col * 0.16, a) + rainbow(vUV.x * 0.9 + vUV.y * 0.6 - t * 0.18) * smoothstep(0.08, 0.7, e) * a * 2.2;\n\
\t\t}\n\
\t\telse if (fx == 56) {     // أضواء ملونة\n\
\t\t\tvec3 g = vec3(0.0);\n\
\t\t\tfor (int i = 0; i < 4; i++) {\n\
\t\t\t\tfloat n = float(i);\n\
\t\t\t\tvec2 q = p - vec2((n / 3.0 - 0.5) * k.x, -0.55 * k.y);\n\
\t\t\t\tfloat d = abs(atan(q.x, q.y) - sin(t * (0.9 + n * 0.23) + n * 2.0) * 0.6);\n\
\t\t\t\tg += rainbow(n * 0.27 + t * 0.07) * smoothstep(0.2, 0.0, d) * smoothstep(1.9, 0.0, length(q));\n\
\t\t\t}\n\
\t\t\tcol = screen(col * (1.0 - a * 0.45), g * a * 1.3);\n\
\t\t}\n\
\t\telse if (fx == 57) {     // أضواء الشرطة، أقل من ومضتين في الثانية\n\
\t\t\tfloat s = sin(t * 8.0);\n\
\t\t\tcol = screen(col * (1.0 - a * 0.4), vec3(1.0, 0.05, 0.08) * max(s, 0.0) * smoothstep(0.75, 0.0, vUV.x) * a * 1.15 + vec3(0.05, 0.2, 1.0) * max(-s, 0.0) * smoothstep(0.25, 1.0, vUV.x) * a * 1.25);\n\
\t\t}\n\
\t\telse if (fx == 58) {     // كشاف\n\
\t\t\tfloat d = length(p - vec2(sin(t * 0.9) * 0.28, cos(t * 0.7) * 0.2) * k);\n\
\t\t\tcol *= mix(1.0, 0.07 + 1.25 * smoothstep(0.34, 0.2, d), a);\n\
\t\t}\n\
\t\telse if (fx == 59) {     // وهج عدسة\n\
\t\t\tvec2 o = vec2(cos(t * 0.35) * 0.36, -0.3 + 0.05 * sin(t * 0.5)) * k;\n\
\t\t\tvec2 q = p - o;\n\
\t\t\tfloat d = length(q);\n\
\t\t\tvec3 g = vec3(1.0, 0.85, 0.6) * (0.035 / (d + 0.02) + 0.006 / (abs(q.y) * 6.0 + abs(q.x) * 0.25 + 0.012));\n\
\t\t\tfor (int i = 1; i < 6; i++) {\n\
\t\t\t\tfloat n = float(i);\n\
\t\t\t\tfloat e = length(p + o * (n * 0.42 - 0.5)) - 0.02 - 0.022 * mod(n * 2.0, 3.0);\n\
\t\t\t\tg += rainbow(n * 0.21) * smoothstep(0.006, -0.006, e) * 0.22;\n\
\t\t\t}\n\
\t\t\tcol = screen(col * (1.0 - a * 0.16), g * a * 1.8);\n\
\t\t}\n\
\t\telse if (fx == 60) {     // مطر\n\
\t\t\tcol = mix(col, vec3(lum(col)) * vec3(0.78, 0.9, 1.05), a * 0.4) * (1.0 - a * 0.18);\n\
\t\t\tfor (int i = 0; i < 4; i++) {\n\
\t\t\t\tfloat n = float(i);\n\
\t\t\t\tvec2 q = vec2(p.x + p.y * 0.12, p.y) * vec2(26.0 + n * 16.0, 1.6 + n * 0.5);\n\
\t\t\t\tq.y -= t * (4.6 - n * 0.6) + h(vec2(floor(q.x), n)) * 9.0;\n\
\t\t\t\tfloat on = step(0.45, h(vec2(floor(q.x), floor(q.y) + n * 13.0)));\n\
\t\t\t\tcol += vec3(0.75, 0.88, 1.0) * on * smoothstep(0.5, 0.36, abs(fract(q.x) - 0.5)) * pow(fract(q.y), 3.0) * smoothstep(1.0, 0.96, fract(q.y)) * a * (0.5 - n * 0.08);\n\
\t\t\t}\n\
\t\t}\n\
\t\telse if (fx == 61) {     // ثلج\n\
\t\t\tfor (int i = 0; i < 5; i++) {\n\
\t\t\t\tfloat n = float(i);\n\
\t\t\t\tvec4 q = cell(p + vec2(sin(t * 0.8 + n * 1.7 + p.y * 3.0) * 0.025, 0.0), 4.0 + n * 3.6, vec2(0.2 * sin(n * 2.0), 1.35), n + 1.0);\n\
\t\t\t\tcol = mix(col, vec3(1.0), smoothstep(0.05 + 0.09 * q.z, 0.01, length(q.xy)) * step(0.25, q.w) * (0.35 + a * 0.65) * step(n, a * 5.0 + 1.0));\n\
\t\t\t}\n\
\t\t\tcol = mix(col, vec3(0.85, 0.92, 1.0), a * 0.1);\n\
\t\t}\n\
\t\telse if (fx == 62) {     // غبار\n\
\t\t\tfloat g = fbm(vec2(p.x * 2.2 - t * 1.4, p.y * 4.5 + sin(p.x * 3.0 + t) * 0.25)) + 0.35 * fbm(p * 9.0 - vec2(t * 4.0, 0.0));\n\
\t\t\tcol = mix(col, vec3(0.86, 0.62, 0.36) * (0.62 + g * 0.55), clamp(a * (0.32 + g * 0.72), 0.0, 0.93));\n\
\t\t\tcol += (gr - 0.5) * a * 0.1;\n\
\t\t}\n\
\t\telse if (fx == 63) {     // شبورة\n\
\t\t\tfloat g = fbm(p * 2.4 + vec2(t * 0.16, t * 0.03)) * 0.7 + 0.45 * fbm(p * 4.0 - vec2(t * 0.24, 0.0));\n\
\t\t\tcol = mix(col, vec3(0.88, 0.91, 0.94), clamp(smoothstep(0.22, 0.78, g) * a * 1.25 * (0.6 + 0.6 * vUV.y), 0.0, 0.95));\n\
\t\t}\n\
\t\telse if (fx == 64) {     // شرار\n\
\t\t\tcol = screen(col, vec3(1.0, 0.28, 0.02) * smoothstep(0.35, 1.1, vUV.y) * a * 0.45);\n\
\t\t\tfor (int i = 0; i < 5; i++) {\n\
\t\t\t\tfloat n = float(i);\n\
\t\t\t\tvec4 q = cell(p + vec2(sin(t * 1.3 + p.y * 7.0 + n) * 0.03, 0.0), 5.0 + n * 3.0, vec2(0.35 * sin(n * 3.0), -1.7 - n * 0.3), n + 1.0);\n\
\t\t\t\tfloat d = length(q.xy);\n\
\t\t\t\tcol += (vec3(1.0, 0.55, 0.12) * smoothstep(0.13, 0.0, d) * 0.75 + vec3(1.0, 0.9, 0.5) * smoothstep(0.045, 0.02, d)) * step(0.35, q.z) * (0.5 + 0.5 * sin(t * 9.0 * q.w + q.z * 40.0)) * a * 1.5;\n\
\t\t\t}\n\
\t\t}\n\
\t\telse if (fx == 65 || fx == 72) {   // قصاصات ملونة، وورد\n\
\t\t\tfor (int i = 0; i < 4; i++) {\n\
\t\t\t\tfloat n = float(i);\n\
\t\t\t\tvec4 q = cell(p + vec2(sin(t * 1.4 + n * 2.0 + p.y * 4.0) * 0.04, 0.0), 4.0 + n * 2.2, vec2(0.15 * sin(n * 5.0), fx == 72 ? 0.8 : 1.6), n + 1.0);\n\
\t\t\t\tvec2 g = rot(t * (q.z * 5.0 - 2.5) + q.w * 6.3) * q.xy;\n\
\t\t\t\tg.y /= (fx == 72 ? 0.6 : 0.25) + (fx == 72 ? 0.4 : 0.75) * abs(cos(t * (2.0 + q.z * 3.0) + q.w * 20.0));\n\
\t\t\t\tif (fx == 65) col = mix(col, 0.25 + 0.75 * rainbow(q.w), step(max(abs(g.x) * 0.6, abs(g.y)), 0.075) * step(0.6 - a * 0.5, q.z));\n\
\t\t\t\telse {\n\
\t\t\t\t\tfloat d = length(g * vec2(1.0, 1.35 + g.x * 3.0));\n\
\t\t\t\t\tcol = mix(col, mix(vec3(0.98, 0.45, 0.6), vec3(1.0, 0.82, 0.87), q.w * 0.6 + d * 3.0), smoothstep(0.15, 0.135, d) * step(0.6 - a * 0.5, q.z) * 0.95);\n\
\t\t\t\t}\n\
\t\t\t}\n\
\t\t}\n\
\t\telse if (fx == 66 || fx == 67) {   // قلوب، ونجوم\n\
\t\t\tfor (int i = 0; i < 4; i++) {\n\
\t\t\t\tfloat n = float(i);\n\
\t\t\t\tvec4 q = cell(p + vec2(sin(t * 1.1 + n * 2.0 + p.y * 5.0) * 0.03, 0.0), 3.0 + n * 1.7, fx == 66 ? vec2(0.0, -0.75) : vec2(0.05, 0.35), n + 1.0);\n\
\t\t\t\tfloat z = (0.1 + 0.09 * q.w) * (fx == 66 ? 0.9 + 0.12 * sin(t * 5.0 + q.z * 30.0) : 0.6 + 0.5 * abs(sin(t * 1.6 + q.z * 30.0)));\n\
\t\t\t\tvec2 g = q.xy / z;\n\
\t\t\t\tfloat s = fx == 66 ? heart(g) : star(rot(q.z * 6.0 + t * 0.6) * g);\n\
\t\t\t\tvec3 g3 = fx == 66 ? mix(vec3(1.0, 0.12, 0.3), vec3(1.0, 0.5, 0.68), q.w) : mix(vec3(1.0, 0.76, 0.1), vec3(1.0, 0.95, 0.6), q.w);\n\
\t\t\t\tcol = mix(col, g3, s * step(0.75 - a * 0.65, q.z));\n\
\t\t\t\tcol += g3 * smoothstep(2.2, 0.4, length(g)) * 0.16 * step(0.75 - a * 0.65, q.z);\n\
\t\t\t}\n\
\t\t}\n\
\t\telse if (fx == 68) {     // فقاعات\n\
\t\t\tfor (int i = 0; i < 4; i++) {\n\
\t\t\t\tfloat n = float(i);\n\
\t\t\t\tvec4 q = cell(p + vec2(sin(t * 1.2 + n + p.y * 6.0) * 0.03, 0.0), 2.4 + n * 1.6, vec2(0.0, -0.7), n + 1.0);\n\
\t\t\t\tfloat z = 0.1 + 0.11 * q.w;\n\
\t\t\t\tfloat d = length(q.xy);\n\
\t\t\t\tfloat on = step(0.7 - a * 0.6, q.z);\n\
\t\t\t\tvec3 g = 0.5 + 0.5 * rainbow(d * 2.0 + q.w + atan(q.x, q.y) * 0.16);\n\
\t\t\t\tcol = screen(col, on * g * (smoothstep(z * 0.55, z, d) * smoothstep(z, z - 0.012, d)) * 0.8);\n\
\t\t\t\tcol += on * smoothstep(z * 0.3, z * 0.08, length(q.xy + z * 0.38)) * 0.85;\n\
\t\t\t}\n\
\t\t}\n\
\t\telse if (fx == 69) {     // برق كل ثانيتين تقريباً\n\
\t\t\tfloat cy = floor(t * 0.55);\n\
\t\t\tfloat q = fract(t * 0.55) * 1.82;\n\
\t\t\tfloat g = exp(-q * 7.0) + 0.55 * step(0.16, q) * exp(-(q - 0.16) * 9.0);\n\
\t\t\tfloat x0 = (h(vec2(cy, 1.0)) - 0.5) * 0.7 * k.x + (noise(vec2(p.y * 5.0, cy)) - 0.5) * 0.3 + (noise(vec2(p.y * 21.0, cy + 4.0)) - 0.5) * 0.09;\n\
\t\t\tfloat x1 = x0 + (p.y + 0.15) * 0.55 * (h(vec2(cy, 5.0)) > 0.5 ? 1.0 : -1.0) + (noise(vec2(p.y * 26.0, cy + 8.0)) - 0.5) * 0.08;\n\
\t\t\tfloat b = 0.0035 / (abs(p.x - x0) + 0.0015) + step(-0.15, p.y) * 0.0016 / (abs(p.x - x1) + 0.0015);\n\
\t\t\tcol = mix(col, col * vec3(0.5, 0.58, 0.82), a * 0.65) + vec3(0.72, 0.82, 1.0) * g * a * (b + 0.38);\n\
\t\t}\n\
\t\telse if (fx == 70) {     // دخان\n\
\t\t\tvec2 q = vec2(p.x * 2.6, p.y * 2.0 + t * 0.55);\n\
\t\t\tfloat g = fbm(q + vec2(fbm(q * 1.4 + t * 0.2), t * 0.1) * 1.2);\n\
\t\t\tcol = mix(col, vec3(0.32, 0.32, 0.35) + g * 0.35, clamp(smoothstep(0.24, 0.62, g + (vUV.y - 0.62) * 0.5) * a * 1.5, 0.0, 0.96));\n\
\t\t}\n\
\t\telse if (fx == 71) {     // تحت الماء\n\
\t\t\tvec2 q = p * 7.0;\n\
\t\t\tfloat g = 0.0;\n\
\t\t\tfor (int i = 0; i < 3; i++) {\n\
\t\t\t\tfloat n = float(i);\n\
\t\t\t\tq += vec2(sin(q.y * 1.1 + t * 0.9 + n), cos(q.x * 1.2 - t * 0.8 + n * 2.0));\n\
\t\t\t\tg += 1.0 / (abs(sin(q.x + q.y)) * 9.0 + 0.6);\n\
\t\t\t}\n\
\t\t\tcol = mix(col, col * vec3(0.32, 0.78, 0.95) + vec3(0.0, 0.05, 0.1), a) + vec3(0.55, 0.95, 1.0) * g * g * 0.2 * a * (1.1 - vUV.y * 0.7);\n\
\t\t}\n\
\t\telse if (fx == 73) col *= step(abs(vUV.y - 0.5), 0.5 - mix(0.05, 0.19, a));\n\
\t\telse if (fx == 74) {\n\
\t\t\tcol = mix(col, col * 0.86 + vec3(0.12, 0.09, 0.05), a);\n\
\t\t\tcol = mix(vec3(0.96, 0.95, 0.92) - (gr - 0.5) * 0.03, col, mask);\n\
\t\t}\n\
\t\telse if (fx == 75) {     // كاميرا فيديو\n\
\t\t\tvec2 q = k * 0.5 - abs(p) - 0.055;\n\
\t\t\tfloat g = step(0.0, min(q.x, q.y)) * step(min(q.x, q.y), 0.007) * step(max(q.x, q.y), 0.11);\n\
\t\t\tg += step(max(abs(p.x), abs(p.y)), 0.032) * step(min(abs(p.x), abs(p.y)), 0.0025);\n\
\t\t\tvec2 o = p + k * 0.5 - vec2(0.105, 0.1);\n\
\t\t\tfloat dot_ = smoothstep(0.02, 0.016, length(o)) * step(0.5, fract(t));\n\
\t\t\tvec2 w = (o - vec2(0.035, -0.019)) / vec2(0.032, 0.038);\n\
\t\t\tint id = int(floor(w.x));\n\
\t\t\tif (id >= 0 && id < 3) g += glyph(vec2(fract(w.x) * 1.35, w.y), id == 0 ? 27565 : (id == 1 ? 31143 : 31015));\n\
\t\t\tg += clock((p - vec2(-0.5 * k.x, 0.5 * k.y) - vec2(0.085, -0.115)) / vec2(0.032, 0.038), t);\n\
\t\t\tvec2 b = p - vec2(0.5 * k.x - 0.12, -0.5 * k.y + 0.1);\n\
\t\t\tg += step(max(abs(b.x) * 0.5, abs(b.y)), 0.018) * (1.0 - step(max(abs(b.x) * 0.5, abs(b.y)), 0.014)) + step(abs(b.x + 0.006), 0.022) * step(abs(b.y), 0.011) + step(abs(b.x - 0.04), 0.004) * step(abs(b.y), 0.008);\n\
\t\t\tcol = mix(col, vec3(l), a * 0.25) * (1.0 - a * 0.1 * step(0.5, fract(p.y * 150.0)));\n\
\t\t\tcol = mix(mix(col, vec3(1.0), clamp(g, 0.0, 1.0) * 0.92), vec3(0.95, 0.08, 0.05), dot_);\n\
\t\t}\n\
\t\telse if (fx == 76) {     // كوميك منقّط\n\
\t\t\tfloat n = mix(120.0, 46.0, a);\n\
\t\t\tvec2 g = rot(0.55) * p * n;\n\
\t\t\tvec3 z = src((floor(g) + 0.5) * rot(0.55) / n * u + 0.5).rgb;\n\
\t\t\tfloat gain = clamp(0.42 / max(middle(), 0.05), 0.8, 2.2);\n\
\t\t\tfloat w = clamp(lum(z) * gain, 0.0, 1.0);\n\
\t\t\tz = clamp(mix(vec3(lum(z)), z, 1.9) * gain, 0.0, 1.0);\n\
\t\t\tvec3 flat_ = floor(z * 3.0 + 0.5) / 3.0;\n\
\t\t\tcol = mix(mix(flat_, vec3(1.0, 0.97, 0.88), 0.55 * smoothstep(0.1, 0.5, w)), flat_ * 0.55, smoothstep(0.04, -0.04, length(fract(g) - 0.5) - sqrt(clamp(0.72 - w, 0.0, 1.0)) * 0.62));\n\
\t\t\tcol *= smoothstep(0.02, 0.12, w) * (1.0 - smoothstep(0.2, 0.55, edge(uv, 0.003 * u) * gain) * 0.95);\n\
\t\t}\n\
\t\telse if (fx == 77) {     // رسم رصاص\n\
\t\t\tfloat e = edge(uv, 0.0018 * u) + 0.7 * edge(uv, 0.004 * u);\n\
\t\t\tfloat g = 0.97 - smoothstep(0.03, 0.55, e) * 0.9;\n\
\t\t\tfloat s = noise(vec2(p.x + p.y, (p.x - p.y) * 0.08) * 330.0);\n\
\t\t\tg -= smoothstep(0.42, 0.05, l) * s * 0.55 + smoothstep(0.2, 0.0, l) * noise(vec2(p.x - p.y, (p.x + p.y) * 0.08) * 330.0) * 0.4;\n\
\t\t\tcol = mix(col, vec3(g) * vec3(1.0, 0.985, 0.95) - (noise(p * 260.0) - 0.5) * 0.05, min(1.0, a * 1.7));\n\
\t\t}\n\
\t\telse if (fx == 78) {     // كرتون\n\
\t\t\tvec3 s = blur(uv, 0.004).rgb;\n\
\t\t\tfloat q = max(lum(s), 0.02);\n\
\t\t\ts *= clamp((floor(q * 5.0 + 0.5) + 0.35) / 5.3 / q, 0.0, 1.5);\n\
\t\t\ts = mix(vec3(lum(s)), s, 1.55) * 1.08;\n\
\t\t\tcol = mix(col, s * (1.0 - smoothstep(0.16, 0.42, edge(uv, 0.0032 * u))), min(1.0, a * 1.7));\n\
\t\t}\n\
\t\telse if (fx == 80) {     // نقش بارز\n\
\t\t\tvec2 e = mix(0.001, 0.0045, a) * u;\n\
\t\t\tcol = vec3(0.52 + (lum(src(uv + e).rgb) - lum(src(uv - e).rgb)) * 2.6) * vec3(1.0, 0.97, 0.92);\n\
\t\t}\n\
\t\telse if (fx == 81) {     // مخطط هندسي\n\
\t\t\tvec2 g = abs(fract(p * 12.0) - 0.5);\n\
\t\t\tvec2 g2 = abs(fract(p * 60.0) - 0.5);\n\
\t\t\tfloat e = smoothstep(0.06, 0.45, edge(uv, 0.002 * u) + 0.4 * edge(uv, 0.004 * u));\n\
\t\t\tcol = mix(col, vec3(0.05, 0.22, 0.55) + l * 0.09 + 0.13 * smoothstep(0.485, 0.5, max(g.x, g.y)) + 0.05 * smoothstep(0.46, 0.5, max(g2.x, g2.y)) + e * 0.95, min(1.0, a * 1.7));\n\
\t\t}\n\
\t\telse if (fx == 82) col = mix(col, 1.0 - col, min(1.0, a * 1.7));\n\
\t\telse if (fx == 83) {\n\
\t\t\tcol = mix(col, vec3(l) * vec3(1.12, 0.93, 0.66), a * 0.6) * 1.05 + (gr - 0.5) * a * 0.24;\n\
\t\t\tcol *= 1.0 - a * 0.5 * step(0.994, h(vec2(floor(p.x * 260.0), floor(t * 9.0)))) - a * 0.35 * smoothstep(0.35, 0.75, r);\n\
\t\t\tvec2 q = vec2(p.x + 0.5 * k.x - 0.05, mod(p.y + 0.25, 0.5) - 0.25);\n\
\t\t\tcol = mix(vec3(0.035, 0.03, 0.028) + step(max(abs(q.x) * 1.5, abs(q.y)), 0.036) * vec3(0.9, 0.85, 0.72), col, mask);\n\
\t\t}\n\
\t\telse if (fx == 84) {     // حبر\n\
\t\t\tfloat m = clamp(middle(), 0.06, 0.6);\n\
\t\t\tfloat s = lum(blur(uv, 0.003).rgb) / m * 0.5;\n\
\t\t\tfloat g = smoothstep(0.24, 0.3, s + (noise(p * 190.0) - 0.5) * 0.1);\n\
\t\t\tg *= mix(1.0, step(0.42, fract((p.x + p.y) * 85.0)), smoothstep(0.52, 0.46, s));\n\
\t\t\tcol = mix(col, vec3(g) * vec3(0.97, 0.95, 0.9) * (1.0 - smoothstep(0.2, 0.5, edge(uv, 0.003 * u) / m * 0.4)), min(1.0, a * 1.7));\n\
\t\t}\n\
\t\tif (fx == 21 || fx == 26) col *= mask;\n\
\t}\n\
\tc.rgb = clamp(col, 0.0, 1.0);\n\
\n\
\t// ---------- 5) الانتقالات ----------\n\
\tfloat s = 0.012;\n\
\tvec2 q = (sc - 0.5) * vec2(1.0, px.y / px.x);\n\
\tfloat far = length(vec2(0.5, 0.5 * px.y / px.x));\n\
\tfloat peak = 1.0 - abs(trp * 2.0 - 1.0);\n\
\tif (tr == 1 || tr == 10 || tr == 26) { if (tr_in) c.a *= smoothstep(0.0, 1.0, trp); }\n\
\telse if (tr == 2 || tr == 3 || tr == 25) {\n\
\t\tvec3 g = tr == 2 ? vec3(0.0) : (tr == 3 ? vec3(1.0) : mix(vec3(1.0, 0.45, 0.1), vec3(1.0, 0.93, 0.7), smoothstep(0.7, 0.0, length(q - vec2(trp - 0.5, 0.0)))));\n\
\t\tc.rgb = mix(c.rgb, g, peak);\n\
\t\tif (tr_in) c.a *= step(0.5, trp);\n\
\t}\n\
\telse if (tr == 8 && tr_in) c.a *= smoothstep(0.35, 0.65, trp);\n\
\telse if ((tr == 9 || tr == 23) && tr_in) c.a *= step(0.5, trp);\n\
\telse if (tr == 11 && tr_in) c.a *= step(fract(sc.y * 8.0), trp);\n\
\telse if (tr == 12 && tr_in) c.a *= smoothstep(0.3, 0.7, trp);\n\
\telse if (tr > 0 && tr_in && tr != 4 && tr != 5 && tr != 24) {\n\
\t\tfloat d = 0.0;           // من صفر (أول مكان ينكشف) إلى واحد\n\
\t\tif (tr == 6) d = 1.0 - sc.x;\n\
\t\telse if (tr == 7) d = length(q) / far;\n\
\t\telse if (tr == 13) d = 1.0 - sc.y;\n\
\t\telse if (tr == 14) d = (1.0 - sc.x + sc.y) * 0.5;\n\
\t\telse if (tr == 15) d = (abs(sc.x - 0.5) + abs(sc.y - 0.5));\n\
\t\telse if (tr == 16) d = fract(atan(q.x, -q.y) / 6.28319 + 1.0);\n\
\t\telse if (tr == 17) { vec2 g = q * 9.0; d = length(fract(g) - 0.5) / 0.72 * 0.55 + (1.0 - sc.x) * 0.45; }\n\
\t\telse if (tr == 18) d = abs(sc.x - 0.5) * 2.0;\n\
\t\telse if (tr == 19) d = clamp(fbm(q * 6.0 + 3.0) * 1.5 - 0.2, 0.0, 1.0);\n\
\t\telse if (tr == 20) d = 1.0 - lum(c.rgb);\n\
\t\telse if (tr == 21 || tr == 22) {\n\
\t\t\tfloat z = max(trp * trp * 3.2, 0.0001);\n\
\t\t\td = trp > 0.97 ? 0.0 : 1.0 - (tr == 21 ? heart(q / z) : star(q / z));\n\
\t\t\tc.a *= 1.0 - d;\n\
\t\t\td = -1.0;\n\
\t\t}\n\
\t\tif (d >= 0.0) c.a *= smoothstep(-s, s, trp * (1.0 + 2.0 * s) - s - d);\n\
\t\tif (tr == 19) c.rgb = mix(c.rgb, vec3(1.0, 0.55, 0.1), smoothstep(0.12, 0.0, trp * (1.0 + 2.0 * s) - s - d) * step(trp, 0.97));\n\
\t}\n\
\toutColor = vec4(c.rgb, c.a * opacity);\n\
}\n\
";
