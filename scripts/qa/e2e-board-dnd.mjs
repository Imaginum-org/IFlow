/**
 * QA browser check (FE-01 / QA-21): a Kanban card dragged to another column is
 * saved. Real pointer drag in a real browser, then the database and a reload are
 * checked. Needs a running dev server on a SEEDED disposable DB.
 *
 * playwright-core is not a project dependency. Install it OUTSIDE the repo and point
 * PLAYWRIGHT_MODULE at it; it drives an installed Edge/Chrome (no browser download):
 *   npm i --prefix <scratch>/pw playwright-core
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> QA_BASE_URL=http://localhost:3100 \
 *   QA_PASSWORD=<seed temp password> PLAYWRIGHT_MODULE=<scratch>/pw/node_modules/playwright-core/index.mjs \
 *   [QA_BROWSER_CHANNEL=msedge|chrome] node scripts/qa/e2e-board-dnd.mjs
 * Also checks a KEYBOARD drag (focus card, Space to lift, ArrowRight, Space to drop) and,
 * with QA_TOUCH=1, a touch long-press drag on a phone-sized context.
 * Exit 0 = card persisted, 1 = not persisted, 2 = setup problem.
 */
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";

const host = (() => { try { return new URL(process.env.DATABASE_URL ?? "").hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) { console.error(`Refusing: DATABASE_URL host "${host}" is not local.`); process.exit(2); }
const BASE = process.env.QA_BASE_URL ?? "http://localhost:3100";
const PASSWORD = process.env.QA_PASSWORD;
const MOD = process.env.PLAYWRIGHT_MODULE;
if (!PASSWORD || !MOD) { console.error("Set QA_PASSWORD and PLAYWRIGHT_MODULE."); process.exit(2); }
const { chromium } = await import(pathToFileURL(MOD).href);

const db = new PrismaClient();
const board = await db.board.findFirstOrThrow({ where: { name: "Dev Board" }, include: { columns: { orderBy: { order: "asc" } } } });
const from = board.columns[0];
const to = board.columns.find((c) => c.id !== from.id);
const ticket = await db.ticket.findFirstOrThrow({ where: { boardId: board.id }, orderBy: { createdAt: "asc" } });
// Start state: the ticket alone in the first column... and the target column empty, so the drop target is unambiguous.
await db.ticket.updateMany({ where: { boardId: board.id, columnId: to.id }, data: { columnId: from.id } });
await db.ticket.update({ where: { id: ticket.id }, data: { columnId: from.id, order: 0 } });
await db.user.update({ where: { username: "admin" }, data: { mustChangePassword: false } });
const colName = async () => (await db.ticket.findUniqueOrThrow({ where: { id: ticket.id }, select: { column: { select: { name: true } } } })).column.name;

const browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL ?? "msedge", headless: true });
let ok = false;
try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 240_000 });
  await page.fill("#identifier", "admin");
  await page.fill("#password", PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 120_000 });
  await page.goto(`${BASE}/board/${board.id}`, { waitUntil: "networkidle", timeout: 240_000 });
  await page.waitForTimeout(1500);
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.headers()["next-action"]) posts.push(r.url()); });

  // Label changed with the keyboard sensors ("<title>. Press Enter to open, Space to move."); accept both.
  const sel = `[aria-label="Open ticket: ${ticket.title}"], [aria-label^="${ticket.title}. "]`;
  const card = page.locator(sel).first();
  const a = await card.boundingBox();
  const target = await page.getByText("Drag a card here").first().boundingBox();
  if (!a || !target) throw new Error("card or empty-column drop zone not found");
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) { await page.mouse.move(a.x + a.width / 2 + i * 3, a.y + a.height / 2 + i); await page.waitForTimeout(30); }
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 30 });
  await page.waitForTimeout(500);
  const lifted = await page.evaluate(() => !!document.querySelector('[class*="rotate-"]'));
  await page.mouse.up();
  await page.waitForTimeout(4000);
  const afterDrop = await colName();
  await page.reload({ waitUntil: "networkidle" });
  const afterReload = await colName();
  const mouseOk = afterDrop !== from.name && afterReload === afterDrop;
  console.log(`${mouseOk ? "PASS" : "FAIL"}  drag "${ticket.title}" ${from.name} → empty column: lifted=${lifted} serverActions=${posts.length} db=${afterDrop} afterReload=${afterReload}`);

  // Keyboard drag: back to the first column, then Space / ArrowRight / Space.
  await db.ticket.updateMany({ where: { boardId: board.id, columnId: to.id }, data: { columnId: from.id } });
  await db.ticket.update({ where: { id: ticket.id }, data: { columnId: from.id, order: 0 } });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  const kcard = page.locator(sel).first();
  await kcard.focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  const announced = await page.evaluate(() => [...document.querySelectorAll('[role="status"][aria-live], [id^="DndLiveRegion"]')].map((e) => e.textContent?.trim()).filter(Boolean).join(" | "));
  const live = () => page.evaluate(() => [...document.querySelectorAll('[id^="DndLiveRegion"]')].map((e) => e.textContent?.trim()).filter(Boolean).join(" | "));
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(500);
  const afterArrow = await live();
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  const afterDropMsg = await live();
  console.log(`      keyboard: afterArrow="${afterArrow}" afterDrop="${afterDropMsg}"`);
  await page.waitForTimeout(4000);
  const kDrop = await colName();
  await page.reload({ waitUntil: "networkidle" });
  const kReload = await colName();
  const keyOk = kDrop === board.columns[1].name && kReload === kDrop;
  const sheetOpened = await page.getByRole("dialog").count();
  console.log(`${keyOk ? "PASS" : "FAIL"}  keyboard drag Space/ArrowRight/Space: ${from.name} → db=${kDrop} afterReload=${kReload} (expected ${board.columns[1].name}); announcement="${announced.slice(0, 120)}"; sheets open after drop=${sheetOpened}`);

  let touchOk = true;
  if (process.env.QA_TOUCH === "1") {
    await db.ticket.update({ where: { id: ticket.id }, data: { columnId: from.id, order: 0 } });
    const tctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: true, storageState: await page.context().storageState() });
    const tp = await tctx.newPage();
    await tp.goto(`${BASE}/board/${board.id}`, { waitUntil: "networkidle", timeout: 240_000 });
    await tp.waitForTimeout(1000);
    const tb = await tp.locator(sel).first().boundingBox();
    const tt = await tp.getByText("Drag a card here").first().boundingBox();
    const cdp = await tctx.newCDPSession(tp);
    const pt = (x, y) => [{ x, y }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(tb.x + tb.width / 2, tb.y + tb.height / 2) });
    await tp.waitForTimeout(400); // TouchSensor delay 200 ms
    for (let i = 1; i <= 20; i++) {
      const x = tb.x + tb.width / 2 + ((tt.x + tt.width / 2) - (tb.x + tb.width / 2)) * (i / 20);
      const y = tb.y + tb.height / 2 + ((tt.y + tt.height / 2) - (tb.y + tb.height / 2)) * (i / 20);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(x, y) });
      await tp.waitForTimeout(25);
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await tp.waitForTimeout(4000);
    const tDrop = await colName();
    touchOk = tDrop !== from.name;
    console.log(`${touchOk ? "PASS" : "FAIL"}  touch long-press drag: ${from.name} → db=${tDrop}`);
    await tctx.close();
  }
  ok = mouseOk && keyOk && touchOk;
} finally {
  await browser.close();
  await db.$disconnect();
}
process.exit(ok ? 0 : 1);
