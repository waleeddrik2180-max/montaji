// يقارن قارئ MP4 بقارئ ffprobe على أي ملفات: node tools/mp4.mjs ملف ملف ...
import fs from "node:fs"; import { execFileSync } from "node:child_process"; import { demux } from "../js/mp4.js";
let bad = 0;
for (const f of process.argv.slice(2)) {
  const t0 = performance.now(), d = await demux(await fs.openAsBlob(f)), ms = performance.now() - t0, name = f.split(/[\\/]/).pop();
  if (!d) { console.log("—    ", name, "مو MP4"); continue; }
  const p = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "packet=stream_index,pts_time,size,pos,flags:stream=index,codec_type,codec_name,duration,disposition:stream_side_data=rotation:format=duration", "-of", "json", f], { maxBuffer: 1 << 30 }));
  for (const kind of ["video", "audio"]) {
    const st = p.streams.find((s) => s.codec_type === kind && !s.disposition?.attached_pic), t = d[kind];
    if (!st) { if (t) { bad++; console.log("FAIL ", name, kind, "زايد"); } continue; }
    if (!t) { bad++; console.log("FAIL ", name, kind, "ناقص", st.codec_name); continue; }
    if (t.raw) { console.log("PASS ", name, kind, "غير مضغوط، يفكه المتصفح"); continue; }
    const pk = p.packets.filter((x) => x.stream_index === st.index && x.pts_time !== undefined);
    // ffprobe يرمي اللي قبل بداية القص، فنقارن من أول عينة مشتركة
    const mine = new Map(Array.from({ length: t.n }, (_, i) => [t.off[i], i]));
    let miss = 0, late = 0, key = 0, size = 0;
    for (const x of pk) { const i = mine.get(+x.pos); if (i === undefined) { miss++; continue; } if (Math.abs(t.pts[i] - x.pts_time) > 0.002) late++; if (kind === "video" && !!t.key[i] !== x.flags.includes("K")) key++; if (t.size[i] !== +x.size) size++; }
    const turn = ((-(st.side_data_list?.find((s) => s.rotation !== undefined)?.rotation ?? 0) / 90 + 4) % 4), okTurn = kind === "audio" || turn === t.turn;
    const fail = miss || late || key || size || !okTurn;
    bad += !!fail;
    console.log(fail ? "FAIL " : "PASS ", name.slice(0, 40), kind, t.config?.codec ?? t.type, t.w ? `${t.w}x${t.h}` : `${t.rate}/${t.ch}`, `لف ${t.turn}`, `${pk.length}/${t.n} عينة`, `ناقص ${miss} متأخر ${late} مفتاح ${key} حجم ${size}`, `مدة ${t.dur.toFixed(3)} / ${(+st.duration || +p.format.duration).toFixed(3)}`, `${ms.toFixed(0)}ms`);
  }
}
process.exit(bad ? 1 : 0);
