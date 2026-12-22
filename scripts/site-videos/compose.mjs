// frames → 1280x914 mp4 + poster, with an eased camera. Keys: [seconds, zoom, centreX 0-1, centreY 0-1]; a move ends at its time.
import { ffmpeg, OUT } from "./lib.mjs"; import fs from "node:fs"; import path from "node:path"; import { spawnSync } from "node:child_process";
const MOVE = 1.0;
const CAM = {
  board: (m) => [[0, 1, .5, .5], [m.drag, 1.4, .52, .32], [m.drop + .9, 1.4, .6, .32], [m.open + .9, 1.08, .5, .5], [m.type + .7, 1.36, .46, .82], [m.sent + 1.2, 1.36, .46, .74]],
  tracker: (m) => [[0, 1, .5, .5], [m.page + 1.1, 1, .5, .4], [m.drawer + 1, 1.2, .4, .45], [m.type + .6, 1.26, .4, .5], [m.approved + 1, 1.2, .4, .4], [m.closed + 1.2, 1.18, .45, .25]],
  meeting: (m) => [[0, 1, .5, .5], [m.menu, 1.25, .5, .42], [m.dialog + 1, 1.45, .5, .4]],
  wiki: (m) => [[0, 1, .5, .5], [1.6, 1.4, .47, .62], [m.done + .8, 1.4, .47, .62]],
};
for (const id of (process.argv[2] ?? "board,tracker,meeting,wiki").split(",")) {
  const dir = path.join(OUT, id), meta = JSON.parse(fs.readFileSync(path.join(dir, "meta.json"))); const keys = CAM[id](Object.fromEntries(meta.marks)); const end = keys[0];
  keys.push([meta.dur - .1, ...end.slice(1)]); // back to the opening shot, so the loop joins up
  // Nested from the last segment to the first: each earlier segment must be tested first.
  const seg = (k) => { let e = String(keys.at(-1)[k]); for (let i = keys.length - 1; i > 0; i--) { const a = keys[i - 1][k], b = keys[i][k], t1 = keys[i][0], mv = Math.max(.05, Math.min(MOVE, t1 - keys[i - 1][0])), t0 = t1 - mv; const u = `((it-${t0.toFixed(3)})/${mv.toFixed(3)})`; e = `if(lt(it,${t0.toFixed(3)}),${a},if(lt(it,${t1.toFixed(3)}),${a}+(${(b - a).toFixed(4)})*${u}*${u}*(3-2*${u}),${e}))`; } return e; };
  const vf = `fps=30,scale=2240:1600,zoompan=z='${seg(1)}':x='max(0,min(iw-iw/zoom,iw*(${seg(2)})-iw/zoom/2))':y='max(0,min(ih-ih/zoom,ih*(${seg(3)})-ih/zoom/2))':d=1:s=1280x914:fps=30,format=yuv420p`;
  const run = (a) => { const r = spawnSync(ffmpeg, ["-y", "-loglevel", "error", ...a], { encoding: "utf8" }); if (r.status) throw new Error(r.stderr.slice(0, 1500)); };
  const mp4 = path.join(OUT, id + ".mp4");
  run(["-f", "concat", "-i", path.join(dir, "list.txt"), "-vf", vf, "-t", String(meta.dur), "-c:v", "libx264", "-preset", "slow", "-crf", "25", "-tune", "animation", "-threads", "3", "-movflags", "+faststart", "-an", mp4]);
  run(["-i", mp4, "-frames:v", "1", "-q:v", "4", path.join(OUT, id + ".jpg")]);
  run(["-i", mp4, "-vf", `fps=${(9 / meta.dur).toFixed(4)},scale=620:-1,tile=3x3`, "-frames:v", "1", path.join(OUT, id + "-sheet.png")]);
  console.log(id, meta.dur.toFixed(1) + "s", (fs.statSync(mp4).size / 1024).toFixed(0) + "KB");
}
