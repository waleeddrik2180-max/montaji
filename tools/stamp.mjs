// يكتب في sw.js قائمة ملفات البرنامج وبصمة كل ملف، عشان التحديث يوصل كامل أو ما يوصل. يشتغل لحاله قبل كل حفظ في جيت: node tools/stamp.mjs [مجلد]
import fs from "node:fs"; import path from "node:path"; import { createHash } from "node:crypto";
const ROOT = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, "..")) + "/";
const files = ["index.html", ...["css", "js"].flatMap((d) => fs.readdirSync(ROOT + d).map((f) => `${d}/${f}`))];
const hash = (x) => createHash("sha256").update(x).digest("base64"), code = Object.fromEntries(files.map((f) => [f, "sha256-" + hash(fs.readFileSync(ROOT + f))]));
const all = JSON.stringify({ "./": code["index.html"], ...code }, null, 1), old = fs.readFileSync(ROOT + "sw.js", "utf8");
const out = old.replace(/const VERSION = "[^"]*", CODE = \{[^}]*\};/, () => `const VERSION = "${hash(all).slice(0, 8)}", CODE = ${all};`);
if (!out.includes(`CODE = ${all};`)) throw Error("ما لقيت القائمة في sw.js");
if (out !== old) fs.writeFileSync(ROOT + "sw.js", out);
