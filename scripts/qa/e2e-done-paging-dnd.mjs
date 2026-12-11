/**
 * QA browser check (BE-13 + new moveTicket ordering): mouse drags into and inside a
 * PAGED Done column (more than DONE_PAGE_SIZE = 30 tickets). After each drop:
 *   - the database board order (order asc, id asc) of the Done column equals what the
 *     browser showed for the loaded page, followed by the NOT-loaded tickets in their
 *     original relative order (they were never on screen, so they must not move);
 *   - a reload shows the same first page.
 * Seeds 35 "QA-DONEPAGE n" tickets with duplicate and gapped orders (legacy data shape),
 * and deletes them at the end. Same prerequisites as e2e-board-dnd.mjs:
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> QA_BASE_URL=http://localhost:3100 \
 *   QA_PASSWORD=<seed temp password> PLAYWRIGHT_MODULE=<scratch>/pw/node_modules/playwright-core/index.mjs \
 *   [QA_BROWSER_CHANNEL=msedge|chrome] [QA_SHOTS=<dir>] node scripts/qa/e2e-done-paging-dnd.mjs
 * Exit 0 = all pass, 1 = a check failed, 2 = setup problem.
 */
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";

const host = (() => { try { return new URL(process.env.DATABASE_URL ?? "").hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) { console.error(`Refusing: DATABASE_URL host "${host}" is not local.`); process.exit(2); }
const BASE = process.env.QA_BASE_URL ?? "http://localhost:3100";
const PASSWORD = process.env.QA_PASSWORD;
const MOD = process.env.PLAYWRIGHT_MODULE;
const SHOTS = process.env.QA_SHOTS;
if (!PASSWORD || !MOD) { console.error("Set QA_PASSWORD and PLAYWRIGHT_MODULE."); process.exit(2); }
const { chromium } = await import(pathToFileURL(MOD).href);

const PREFIX = "QA-DONEPAGE";
const db = new PrismaClient();
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };

const admin = await db.user.findUniqueOrThrow({ where: { username: "admin" } });
await db.user.update({ where: { id: admin.id }, data: { mustChangePassword: false, isActive: true } });
const board = await db.board.findFirstOrThrow({ where: { organizationId: admin.organizationId, name: "Dev Board" }, include: { columns: { orderBy: { order: "asc" } } } });
const done = board.columns.find((c) => c.category === "DONE");
// The mover starts in the column just before Done, so both are on screen together.
const todo = [...board.columns].filter((c) => c.category !== "DONE" && c.order < (done?.order ?? 0)).at(-1);
if (!done || !todo) { console.error("Dev Board needs a Done-category column and another column."); process.exit(2); }

await db.ticket.deleteMany({ where: { boardId: board.id, title: { startsWith: PREFIX } } });
// Move any other Done tickets out of the way so the column holds only seeded ones.
const parked = await db.ticket.findMany({ where: { boardId: board.id, columnId: done.id }, select: { id: true, order: true } });
await db.ticket.updateMany({ where: { id: { in: parked.map((p) => p.id) } }, data: { columnId: todo.id } });
for (let i = 0; i < 35; i++) {
  // Duplicates (i>>1) and a gap after 20: the shapes the planner must cope with.
  const order = (i >> 1) + (i > 20 ? 50 : 0);
  await db.ticket.create({ data: { organizationId: board.organizationId, boardId: board.id, columnId: done.id, title: `${PREFIX} ${String(i).padStart(2, "0")}`, department: board.department, order, createdById: admin.id, completedAt: new Date() } });
}
const mover = await db.ticket.create({ data: { organizationId: board.organizationId, boardId: board.id, columnId: todo.id, title: `${PREFIX} mover`, department: board.department, order: -100, createdById: admin.id } });

const dbOrder = async () => (await db.ticket.findMany({ where: { boardId: board.id, columnId: done.id }, orderBy: [{ order: "asc" }, { id: "asc" }], select: { title: true } })).map((t) => t.title);
const seq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

const browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL ?? "msedge", headless: true });
try {
  const page = await (await browser.newContext({ viewport: { width: 2200, height: 1200 } })).newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 240_000 });
  await page.fill("#identifier", "admin");
  await page.fill("#password", PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 120_000 });
  await page.goto(`${BASE}/board/${board.id}`, { waitUntil: "networkidle", timeout: 240_000 });
  await page.waitForTimeout(1500);

  const card = (title) => page.locator(`[aria-label^="${title}. "]`).first();
  // Cards inside the Done column only, in DOM (display) order.
  const shownDone = () => page.evaluate(({ p, name }) => {
    const col = [...document.querySelectorAll(".board-column")].find((c) => c.querySelector("h3")?.textContent?.trim() === name);
    return col ? [...col.querySelectorAll(`[aria-label^="${p} "]`)].map((e) => e.getAttribute("aria-label").split(". Press")[0]) : [];
  }, { p: PREFIX, name: done.name });
  const visibleDone = shownDone;

  const initial = await dbOrder();
  const loaded0 = await visibleDone();
  check("Done column is paged: 30 of 35 loaded, in board order", loaded0.length === 30 && seq(loaded0, initial.slice(0, 30)),
    `shown=${loaded0.length} first=${loaded0[0]} last=${loaded0.at(-1)}`);
  const showMore = await page.getByText(/Show more \(5 older\)/).count();
  check('"Show more (5 older)" offered', showMore === 1);

  async function drag(srcTitle, dstTitle, nudgeY = 0) {
    await card(srcTitle).scrollIntoViewIfNeeded();
    const a = await card(srcTitle).boundingBox();
    const b = await card(dstTitle).boundingBox();
    if (!a || !b) throw new Error(`card not found: ${srcTitle} / ${dstTitle}`);
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) { await page.mouse.move(a.x + a.width / 2 + i * 3, a.y + a.height / 2 + i); await page.waitForTimeout(30); }
    const b2 = await card(dstTitle).boundingBox(); // may shift once the card leaves its column
    await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2 + nudgeY, { steps: 30 });
    await page.waitForTimeout(400);
    await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2 + nudgeY + 2, { steps: 3 });
    await page.waitForTimeout(400);
    await page.mouse.up();
    await page.waitForTimeout(4000);
  }

  async function verify(label, before) {
    const shown = (await shownDone()).filter((t) => t.startsWith(PREFIX));
    const after = await dbOrder();
    const notLoaded = before.filter((t) => !shown.includes(t));
    const expected = [...shown, ...notLoaded];
    check(`${label}: DB order = shown page + not-loaded tickets in original order`, seq(after, expected),
      seq(after, expected) ? `n=${after.length}` : `\n   shown   =${JSON.stringify(shown)}\n   expected=${JSON.stringify(expected)}\n   db      =${JSON.stringify(after)}`);
    const unloadedRel = after.filter((t) => notLoaded.includes(t));
    check(`${label}: not-loaded tickets keep their relative order and stay at the end`, seq(unloadedRel, notLoaded) && seq(after.slice(-notLoaded.length), notLoaded), JSON.stringify(notLoaded));
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(1000);
    const reloaded = (await shownDone()).filter((t) => t.startsWith(PREFIX));
    check(`${label}: reload shows the same first page`, seq(reloaded, after.slice(0, 30)), `reloaded[0..4]=${JSON.stringify(reloaded.slice(0, 5))}`);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/donepage-${label.replace(/\W+/g, "-")}.png` });
    return { shown, after };
  }

  // A: To Do -> Done, dropped onto the 4th card of the paged column.
  const before1 = await dbOrder();
  const target1 = loaded0[3];
  await drag(`${PREFIX} mover`, target1);
  const r1 = await verify("A into paged Done", before1);
  const pos1 = r1.after.indexOf(`${PREFIX} mover`);
  check("A: mover landed near the drop target (index 2..5), not at the end or the top", pos1 >= 2 && pos1 <= 5, `index=${pos1} target was index 3`);
  const doneAt = (await db.ticket.findUniqueOrThrow({ where: { id: mover.id } })).completedAt;
  check("A: completedAt set on entering Done", !!doneAt);

  // B: reorder inside Done: first card down onto the 6th.
  const before2 = await dbOrder();
  const first = before2[0], sixth = before2[5];
  await drag(first, sixth, 10);
  const r2 = await verify("B reorder inside Done", before2);
  const pos2 = r2.after.indexOf(first);
  check("B: moved card is now below where it was (index 3..6)", pos2 >= 3 && pos2 <= 6, `index=${pos2}`);

  // C: reorder inside Done: a lower card (6th, still on screen) up to the top.
  const before3 = await dbOrder();
  const tenth = before3[5], top = before3[0];
  await drag(tenth, top, -10);
  const r3 = await verify("C reorder to top", before3);
  check("C: moved card is now first", r3.after[0] === tenth, `first=${r3.after[0]}`);

  // D: Show more, then everything the browser shows matches the DB exactly.
  await page.getByText(/Show more/).first().click();
  await page.waitForTimeout(2500);
  const all = (await shownDone()).filter((t) => t.startsWith(PREFIX));
  check("D: after Show more, browser order equals DB order (all 36)", seq(all, await dbOrder()), `shown=${all.length}`);
} finally {
  await browser.close();
  await db.ticket.deleteMany({ where: { boardId: board.id, title: { startsWith: PREFIX } } });
  await db.ticket.updateMany({ where: { id: { in: parked.map((p) => p.id) } }, data: { columnId: done.id } });
  for (const p of parked) await db.ticket.update({ where: { id: p.id }, data: { order: p.order } });
  await db.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
