/** Shared helpers for the website clips: sign in, a visible cursor, smooth mouse moves, frame capture. See README.md. */
import { createRequire } from "node:module"; import fs from "node:fs"; import path from "node:path";
if (!process.env.TOOLS_DIR) throw new Error("Set TOOLS_DIR (see README.md)");
const req = createRequire(path.join(process.env.TOOLS_DIR, "package.json"));
const { chromium } = req("playwright-core"); export const ffmpeg = req("ffmpeg-static");
export const BASE = "http://localhost:3100", OUT = path.join(process.env.TOOLS_DIR, "out");
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const launch = () => chromium.launch({ channel: "chrome", headless: true, args: ["--force-color-profile=srgb", "--hide-scrollbars"] });
const CURSOR = () => { const add = () => { if (document.getElementById("__cur") || !document.body) return; const c = document.createElement("div"); c.id = "__cur"; c.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:26px;height:26px;transform:translate(-100px,-100px);filter:drop-shadow(0 2px 3px rgba(20,20,60,.35))";
  c.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" style="transition:transform .12s;transform-origin:4px 3px"><path d="M4 2.5v17l4.6-4.3 2.9 6.6 3-1.3-2.9-6.5h6.3z" fill="#16162e" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>'; document.documentElement.appendChild(c);
  const p = JSON.parse(sessionStorage.__cp || "null"); if (p) c.style.transform = `translate(${p[0] - 4}px,${p[1] - 3}px)`;
  addEventListener("mousemove", (e) => { c.style.transform = `translate(${e.clientX - 4}px,${e.clientY - 3}px)`; sessionStorage.__cp = JSON.stringify([e.clientX, e.clientY]); }, true);
  addEventListener("mousedown", () => (c.firstChild.style.transform = "scale(.82)"), true); addEventListener("mouseup", () => (c.firstChild.style.transform = ""), true); };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", add); else add(); setInterval(add, 200); };
export async function person(browser, username, size, cursor = true) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, locale: "en-GB", timezoneId: "Asia/Kolkata", colorScheme: "light" });
  if (cursor) await ctx.addInitScript(CURSOR);
  const page = await ctx.newPage(); await page.goto(BASE + "/login");
  await page.fill('input[name="identifier"], input[type="text"], input[type="email"]', username); await page.fill('input[type="password"]', "demo-pass-1234");
  await page.click('button[type="submit"]'); await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });
  page.__p = [size.width * 0.6, size.height * 0.75]; return page;
}
export async function glide(page, x, y, ms = 650) { const [a, b] = page.__p, t0 = Date.now(); for (;;) { const k = Math.min(1, (Date.now() - t0) / ms), e = k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; await page.mouse.move(a + (x - a) * e, b + (y - b) * e); if (k >= 1) break; await sleep(12); } page.__p = [x, y]; }
export async function to(page, loc, ms, fx = .5, fy = .5) { const b = await loc.boundingBox(); if (!b) throw new Error("no box " + loc); await glide(page, b.x + b.width * fx, b.y + b.height * fy, ms); return b; }
export async function click(page, loc, ms, fx, fy) { await to(page, loc, ms, fx, fy); await sleep(140); await page.mouse.down(); await sleep(90); await page.mouse.up(); }
export async function record(page, name) {
  const dir = path.join(OUT, name); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page), frames = []; const s = page.viewportSize(); let n = 0;
  cdp.on("Page.screencastFrame", (f) => { const file = `${String(n++).padStart(5, "0")}.jpg`; fs.writeFileSync(path.join(dir, file), Buffer.from(f.data, "base64")); frames.push([f.metadata.timestamp, file]); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
  const t0 = Date.now() / 1000; const marks = [];
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: s.width * 2, maxHeight: s.height * 2, everyNthFrame: 1 });
  return { mark: (label) => marks.push([label, Date.now() / 1000 - (frames[0]?.[0] ?? t0)]), stop: async () => { const end = Date.now() / 1000; await cdp.send("Page.stopScreencast"); await sleep(200);
    let txt = "ffconcat version 1.0\n"; frames.forEach(([t, f], i) => { txt += `file ${f}\nduration ${Math.max(.001, (frames[i + 1]?.[0] ?? end) - t).toFixed(4)}\n`; }); txt += `file ${frames.at(-1)[1]}\n`; fs.writeFileSync(path.join(dir, "list.txt"), txt);
    const dur = end - frames[0][0]; fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ dur, marks, frames: frames.length })); console.log(name, "frames", frames.length, "dur", dur.toFixed(1), "fps", (frames.length / dur).toFixed(1), JSON.stringify(marks.map(([l, t]) => [l, +t.toFixed(2)]))); } };
}
