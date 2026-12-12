/**
 * QA browser check for work-flow W1: the Create dialog (C key, top bar, ⌘K), issue keys on
 * cards and in the panel, /browse links, changing an issue's type, and Board settings
 * (add, move and delete a column).
 *
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> QA_BASE_URL=http://localhost:3100 \
 *   QA_PASSWORD=<seed temp password> PLAYWRIGHT_MODULE=<scratch>/pw/node_modules/playwright-core/index.mjs \
 *   [QA_SHOTS=<folder for screenshots>] node scripts/qa/e2e-w1-create-and-settings.mjs
 * Creates issues and a column on the seeded Dev Board and removes them afterwards.
 * Exit 0 = all pass, 1 = a check failed, 2 = setup problem.
 */
import path from "node:path";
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

const db = new PrismaClient();
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
// Waits out open/close animations first, so a shot never catches a half-faded dialog.
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };

const admin = await db.user.findUniqueOrThrow({ where: { username: "admin" } });
const kamal = await db.user.findUniqueOrThrow({ where: { username: "kamal" } });
const org = admin.organizationId;
await db.user.update({ where: { id: admin.id }, data: { mustChangePassword: false, isActive: true } });
const dev = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Dev Board" }, include: { columns: true } });
await db.user.update({ where: { id: kamal.id }, data: { accessibleBoards: { connect: { id: dev.id } } } });
const stamp = Date.now().toString(36);
const TITLE = `QA-W1 login page crashes ${stamp}`;
const COLUMN = `QA Blocked ${stamp}`;

const browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL ?? "msedge", headless: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 240_000 });
  await page.fill("#identifier", "admin");
  await page.fill("#password", PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL((x) => !x.pathname.startsWith("/login"), { timeout: 120_000 });

  // ── Keys on the board ──
  await page.goto(`${BASE}/board/${dev.id}`, { waitUntil: "networkidle", timeout: 240_000 });
  const someTicket = await db.ticket.findFirstOrThrow({ where: { boardId: dev.id }, orderBy: { number: "asc" } });
  await page.locator(`text=${dev.key}-${someTicket.number}`).first().waitFor({ timeout: 60_000 }).catch(() => {});
  check(`cards show keys such as ${dev.key}-${someTicket.number}`, (await page.locator(`text=${dev.key}-${someTicket.number}`).count()) > 0);
  check("the board header shows the board's key", (await page.locator("header").getByText(dev.key, { exact: true }).count()) > 0);
  await shot(page, "w1-board");

  // ── C opens the Create dialog, on the board on screen ──
  await page.locator("body").click({ position: { x: 5, y: 600 } });
  await page.keyboard.press("c");
  const dialog = page.getByRole("dialog", { name: "Create issue" });
  await dialog.waitFor({ timeout: 30_000 });
  check("pressing C opens the Create dialog", await dialog.isVisible());
  const boardSelect = dialog.getByLabel("Board");
  check("the dialog starts on the board on screen", (await boardSelect.inputValue()) === dev.id);
  await dialog.getByLabel("Status").locator("option").first().waitFor({ state: "attached", timeout: 30_000 });
  await page.waitForFunction(() => !Array.from(document.querySelectorAll('[role="dialog"] option')).some((o) => o.textContent === "Loading…"), null, { timeout: 30_000 });
  await dialog.getByRole("radio", { name: "Bug" }).click();
  await dialog.getByLabel("Title").fill(TITLE);
  await dialog.getByLabel("Description").fill("Open /login on Safari and press Enter.");
  await dialog.getByLabel("Priority").selectOption("HIGH");
  await dialog.getByLabel("Assignees").selectOption(kamal.id);
  const firstLabel = dialog.locator("fieldset").filter({ hasText: "Labels" }).getByRole("button").first();
  if (await firstLabel.count()) await firstLabel.click();
  await shot(page, "w1-create-dialog");
  const counterBefore = (await db.board.findUniqueOrThrow({ where: { id: dev.id }, select: { ticketCounter: true } })).ticketCounter;
  await dialog.getByRole("button", { name: "Create issue" }).click();
  const expectedKey = `${dev.key}-${counterBefore + 1}`;
  await page.getByText(`${expectedKey} created`).waitFor({ timeout: 30_000 }).catch(() => {});
  check(`the toast names the new key (${expectedKey})`, (await page.getByText(`${expectedKey} created`).count()) > 0);
  check("the dialog closes after creating", !(await dialog.isVisible().catch(() => false)));
  const created = await db.ticket.findFirst({ where: { title: TITLE }, include: { labels: true } });
  check("the issue is saved as a High Bug, assigned to kamal", created?.type === "BUG" && created.priority === "HIGH" && created.assigneeId === kamal.id, JSON.stringify({ type: created?.type, priority: created?.priority }));
  check("it took the board's next number", created?.number === counterBefore + 1, `number=${created?.number}`);
  await page.locator(`text=${expectedKey}`).first().waitFor({ timeout: 30_000 }).catch(() => {});
  check("its card appears on the board with the key", (await page.locator(`text=${expectedKey}`).count()) > 0);

  // ── /browse opens it; the panel shows the key; changing the type ──
  if (created) {
    await page.goto(`${BASE}/browse/${expectedKey.toLowerCase()}`, { waitUntil: "networkidle", timeout: 240_000 });
    await page.waitForURL((x) => x.pathname === `/board/${dev.id}` && x.searchParams.get("ticket") === created.id, { timeout: 60_000 }).catch(() => {});
    check("/browse/<key> opens the issue on its board", page.url().includes(`/board/${dev.id}`) && page.url().includes(`ticket=${created.id}`), page.url());
    const crumb = page.getByRole("navigation", { name: "Breadcrumb" });
    await crumb.waitFor({ timeout: 60_000 }).catch(() => {});
    check("the issue panel shows the key", (await crumb.getByText(expectedKey).count()) > 0);
    await shot(page, "w1-panel");
    await page.getByLabel("Issue type").selectOption("STORY");
    let typed = null;
    for (let i = 0; i < 30 && typed !== "STORY"; i++) {
      typed = (await db.ticket.findUniqueOrThrow({ where: { id: created.id }, select: { type: true } })).type;
      if (typed !== "STORY") await page.waitForTimeout(300);
    }
    check("changing the type in the panel saves it", typed === "STORY", String(typed));
    check("the change is in the issue's history", (await db.activityLog.count({ where: { ticketId: created.id, action: "TYPE_CHANGED", fromValue: "BUG", toValue: "STORY" } })) === 1);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
  }

  // ── ⌘K → Create issue ──
  await page.keyboard.press("Control+k");
  const palette = page.getByPlaceholder(/Search|jump/i).first();
  await palette.waitFor({ timeout: 30_000 }).catch(() => {});
  await palette.fill("create issue");
  await page.waitForTimeout(400);
  await page.keyboard.press("Enter");
  await dialog.waitFor({ timeout: 30_000 }).catch(() => {});
  check("⌘K → Create issue opens the dialog", await dialog.isVisible().catch(() => false));
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden", timeout: 10_000 }).catch(() => {});

  // ── Board settings: add a column, move it, delete it ──
  await page.goto(`${BASE}/board/${dev.id}`, { waitUntil: "networkidle", timeout: 240_000 });
  await page.getByRole("button", { name: "Board settings" }).click();
  const settings = page.getByRole("dialog", { name: "Board settings" });
  await settings.waitFor({ timeout: 30_000 });
  check("Board settings opens for an Admin", await settings.isVisible());
  await shot(page, "w1-board-settings");
  await settings.getByLabel("New column").fill(COLUMN);
  await settings.getByLabel("Counts as").last().selectOption("TODO");
  await settings.getByRole("button", { name: "Add column" }).click();
  let col = null;
  for (let i = 0; i < 30 && !col; i++) {
    col = await db.column.findFirst({ where: { boardId: dev.id, name: COLUMN } });
    if (!col) await page.waitForTimeout(300);
  }
  check("adding a column saves it, last, as To do", !!col && col.category === "TODO" && col.order === dev.columns.length, JSON.stringify(col && { order: col.order, category: col.category }));
  await page.locator(`h3:text-is("${COLUMN}")`).waitFor({ timeout: 30_000 }).catch(() => {});
  check("the new column appears on the board behind the dialog", (await page.locator(`h3:text-is("${COLUMN}")`).count()) > 0);
  if (col) {
    await settings.getByRole("button", { name: `Move ${COLUMN} up` }).click();
    let moved = null;
    for (let i = 0; i < 30 && moved !== col.order - 1; i++) {
      moved = (await db.column.findUniqueOrThrow({ where: { id: col.id }, select: { order: true } })).order;
      if (moved !== col.order - 1) await page.waitForTimeout(300);
    }
    check("moving it up swaps it with the column before", moved === col.order - 1, `order=${moved}`);
    await page.waitForTimeout(800);
    await settings.getByRole("button", { name: `Delete ${COLUMN}` }).click();
    await settings.getByRole("button", { name: "Delete column" }).click();
    let gone = false;
    for (let i = 0; i < 30 && !gone; i++) {
      gone = !(await db.column.findUnique({ where: { id: col.id } }));
      if (!gone) await page.waitForTimeout(300);
    }
    check("deleting the empty column removes it", gone);
    const orders = (await db.column.findMany({ where: { boardId: dev.id }, orderBy: { order: "asc" }, select: { order: true } })).map((c) => c.order);
    check("the other columns are numbered 0..n-1 again", orders.every((o, i) => o === i), orders.join(","));
  }

  // Midnight theme look at the Create dialog.
  if (SHOTS) {
    await page.evaluate(() => localStorage.setItem("theme", "dark"));
    await page.goto(`${BASE}/board/${dev.id}`, { waitUntil: "networkidle", timeout: 240_000 });
    await page.locator("body").click({ position: { x: 5, y: 600 } });
    await page.keyboard.press("c");
    await dialog.waitFor({ timeout: 30_000 }).catch(() => {});
    await page.waitForTimeout(1200);
    await shot(page, "w1-create-dialog-dark");
    await page.evaluate(() => localStorage.setItem("theme", "light"));
  }
  await ctx.close();
} finally {
  await browser.close();
  const made = await db.ticket.findMany({ where: { title: { startsWith: "QA-W1" } }, select: { id: true } });
  await db.notification.deleteMany({ where: { ticketId: { in: made.map((t) => t.id) } } });
  await db.ticket.deleteMany({ where: { id: { in: made.map((t) => t.id) } } });
  await db.column.deleteMany({ where: { boardId: dev.id, name: COLUMN, tickets: { none: {} } } });
  await db.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
