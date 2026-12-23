/** The four recordings. node scenes.mjs [board,tracker,meeting,wiki] */
import { launch, person, BASE, sleep, glide, to, click, record } from "./lib.mjs";
const SIZE = { width: 1120, height: 800 }, only = process.argv[2];
const b = await launch();
const prep = async (p, u, wait) => { await p.goto(BASE + u, { waitUntil: "load" }); await sleep(1500); const c = p.getByRole("button", { name: /collapse/i }).first(); if (await c.isVisible().catch(() => false)) await c.click(); if (wait) await wait.waitFor(); await sleep(900); };
const type = async (p, text, ms = 48) => { for (const ch of text) { await p.keyboard.type(ch); await sleep(ms + Math.random() * 26); } };
const scenes = {
  async board() {
    const p = await person(b, "rahul", SIZE); const href = await p.locator('a[href^="/board/"]').first().getAttribute("href");
    const card = p.locator('[aria-label*="Checkout: payment step"]').first(); await prep(p, href, card);
    await glide(p, 760, 560, 300); const r = await record(p, "board"); await sleep(700);
    await to(p, card, 800, .5, .4); await sleep(200); await p.mouse.down(); await glide(p, p.__p[0] + 12, p.__p[1] + 6, 160);
    const tgt = await p.locator('[aria-label*="Onboarding checklist"]').first().boundingBox(); r.mark("drag"); await glide(p, tgt.x + tgt.width * .5, tgt.y + tgt.height * .35, 1000); await sleep(320); await p.mouse.up(); r.mark("drop"); await sleep(1100);
    await click(p, card, 450, .5, .25); r.mark("open"); const box = p.getByLabel("Comment body").first(); await box.waitFor(); await sleep(900);
    await box.scrollIntoViewIfNeeded(); await sleep(300); await click(p, box, 650, .3, .5); r.mark("type"); await type(p, "@Mee"); await sleep(450); await p.keyboard.press("Enter"); await sleep(200); await type(p, "can you run the card tests before Thursday?", 34); await sleep(350);
    await click(p, p.getByRole("button", { name: /^comment$/i }).last(), 600); r.mark("sent"); await sleep(2100); await r.stop();
  },
  async tracker() {
    const p = await person(b, "dev", SIZE); const row = p.getByText("Checkout: payment step").first(); await prep(p, "/page-tracker", row);
    await glide(p, 800, 640, 300); const r = await record(p, "tracker"); await sleep(800);
    await click(p, row, 800); r.mark("page"); const item = p.getByText("Checkout: build the page").first(); await item.waitFor({ timeout: 15000 }); await sleep(1300);
    await item.scrollIntoViewIfNeeded(); await sleep(400); await click(p, item, 750); r.mark("drawer"); const c = p.getByPlaceholder(/What's good/).first(); await c.waitFor(); await sleep(1000);
    await click(p, c, 650, .3, .5); r.mark("type"); await type(p, "Error states look right. Nice work.", 36); await sleep(300);
    await click(p, p.getByRole("button", { name: /^approve$/i }).first(), 600); r.mark("approved"); await sleep(2000);
    await click(p, p.getByRole("button", { name: "Close" }).first(), 700); r.mark("closed"); await sleep(500); await p.evaluate(() => { const s = [...document.querySelectorAll("main, main *")].find((e) => e.scrollTop > 0); s?.scrollTo({ top: 0, behavior: "smooth" }); }); await sleep(2000); await r.stop();
  },
  async meeting() {
    const p = await person(b, "dev", SIZE); await prep(p, "/meetings", p.getByText("Weekly planning").first());
    await glide(p, 620, 640, 300); const r = await record(p, "meeting"); await sleep(900);
    await to(p, p.getByText("Checkout design review").first(), 700); await sleep(450);
    const more = p.locator('button[aria-expanded][aria-label*="Weekly planning"], button[aria-label*="ctions"]').first(); await click(p, more, 750); r.mark("menu"); await sleep(450);
    await click(p, p.getByText("Attendance", { exact: true }).first(), 500); r.mark("dialog"); await p.getByText("Anika Kapoor").last().waitFor(); await sleep(1100);
    for (const n of ["Rahul Sharma", "Meera Joshi", "Anika Kapoor"]) { await to(p, p.getByRole("dialog").getByText(n).first(), 600); await sleep(420); } r.mark("missed"); await sleep(1900); await r.stop();
  },
  async wiki() {
    const p = await person(b, "rahul", SIZE), q = await person(b, "anika", SIZE, false);
    await p.goto(BASE + "/docs", { waitUntil: "networkidle" }); const id = await p.locator('a[href^="/docs/"]', { hasText: "How we release" }).first().getAttribute("href");
    const ep = p.locator(".ProseMirror"), eq = q.locator(".ProseMirror"); await prep(p, id, ep); await prep(q, id, eq); await sleep(1500);
    await eq.getByText("Run the checkout test cases").click(); await q.keyboard.press("End");
    await glide(p, 760, 620, 300); const r = await record(p, "wiki"); await sleep(700);
    const other = (async () => { await q.keyboard.press("Enter"); await sleep(250); await type(q, "Post the release notes in this wiki", 70); await sleep(700); await q.keyboard.press("Enter"); await type(q, "Tell support what changed", 75); })();
    await sleep(900); const para = ep.getByText("We ship on Thursdays."); await click(p, para, 800, .5, .8); await p.keyboard.press("End"); r.mark("type"); await sleep(300);
    await type(p, " If a checkout test fails, it waits for the next Thursday.", 62); await other; r.mark("done"); await sleep(1900); await r.stop();
  },
};
for (const [n, f] of Object.entries(scenes)) if (!only || only.split(",").includes(n)) try { await f(); } catch (e) { console.log("FAIL", n, String(e).slice(0, 400)); process.exitCode = 1; }
await b.close();
