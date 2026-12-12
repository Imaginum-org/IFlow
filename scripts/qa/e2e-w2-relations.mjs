/**
 * QA browser check for work-flow W2 in the issue panel: choosing an epic, adding a sub-task,
 * linking issues (a linked issue the viewer can't open shows as "Restricted"), Watch, the
 * description editor with image attach, the epic chip on cards and the Epic field in Create.
 *
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> QA_BASE_URL=http://localhost:3100 \
 *   QA_PASSWORD=<seed temp password> PLAYWRIGHT_MODULE=<scratch>/pw/node_modules/playwright-core/index.mjs \
 *   [QA_SHOTS=<folder for screenshots>] node scripts/qa/e2e-w2-relations.mjs
 * Creates QA-W2 issues on the seeded Dev and Design boards and removes them afterwards.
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
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };

const admin = await db.user.findUniqueOrThrow({ where: { username: "admin" } });
const kamal = await db.user.findUniqueOrThrow({ where: { username: "kamal" } });
const org = admin.organizationId;
await db.user.updateMany({ where: { id: { in: [admin.id, kamal.id] } }, data: { mustChangePassword: false, isActive: true } });
const dev = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Dev Board" }, include: { columns: { orderBy: { order: "asc" } } } });
const design = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Design Board" }, include: { columns: { orderBy: { order: "asc" } } } });
await db.user.update({ where: { id: kamal.id }, data: { role: "MEMBER", accessibleBoards: { connect: { id: dev.id }, disconnect: { id: design.id } } } });
const stamp = Date.now().toString(36);
const todo = dev.columns.find((c) => c.category === "TODO") ?? dev.columns[0];
const base = { organizationId: org, department: dev.department, createdById: admin.id, order: 900 };
const epic = await db.ticket.create({ data: { ...base, boardId: dev.id, columnId: todo.id, title: `QA-W2 Checkout revamp ${stamp}`, type: "EPIC" } });
const task = await db.ticket.create({ data: { ...base, boardId: dev.id, columnId: todo.id, title: `QA-W2 Card form validation ${stamp}`, type: "TASK", order: 901 } });
const hidden = await db.ticket.create({
  data: { ...base, department: design.department, boardId: design.id, columnId: design.columns[0].id, title: `QA-W2 secret design brief ${stamp}`, type: "TASK" },
});
const keyOf = (t, b) => `${b.key}-${t.number}`;
const [EK, TK, HK] = [keyOf(epic, dev), keyOf(task, dev), keyOf(hidden, design)];

const browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL ?? "msedge", headless: true });
const loginAs = async (ctx, who) => {
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 240_000 });
  await page.fill("#identifier", who);
  await page.fill("#password", PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL((x) => !x.pathname.startsWith("/login"), { timeout: 120_000 });
  return page;
};
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await loginAs(ctx, "admin");
  await page.goto(`${BASE}/board/${dev.id}?ticket=${task.id}`, { waitUntil: "networkidle", timeout: 240_000 });
  const panel = page.getByRole("dialog", { name: /^Issue:/ });
  await panel.waitFor({ timeout: 60_000 });
  check(`the panel opens ${TK}`, (await panel.getByText(TK).count()) > 0);

  // ── Epic ──
  await panel.getByRole("button", { name: "Choose epic" }).click();
  const pop = page.getByRole("dialog", { name: "Choose epic" });
  await pop.getByLabel("Search epics").fill("Checkout revamp");
  await pop.getByRole("button", { name: new RegExp(EK) }).click();
  await panel.getByRole("link", { name: new RegExp(EK) }).first().waitFor({ timeout: 30_000 }).catch(() => {});
  check("choosing an epic saves it and shows it in the panel", (await db.ticket.findUniqueOrThrow({ where: { id: task.id } })).parentId === epic.id && (await panel.getByText(EK).count()) > 0);

  // ── Sub-task ──
  await panel.getByRole("button", { name: "Add sub-task" }).click();
  await panel.getByLabel("New sub-task title").fill(`QA-W2 Luhn check ${stamp}`);
  await panel.getByRole("button", { name: "Add", exact: true }).click();
  await panel.getByText(`QA-W2 Luhn check ${stamp}`).waitFor({ timeout: 30_000 }).catch(() => {});
  const sub = await db.ticket.findFirst({ where: { title: `QA-W2 Luhn check ${stamp}` } });
  check("adding a sub-task creates it under the issue", sub?.type === "SUBTASK" && sub?.parentId === task.id);
  check("the sub-task list shows it with progress", (await panel.getByText(`QA-W2 Luhn check ${stamp}`).count()) > 0 && (await panel.getByText("0 of 1 done").count()) > 0);
  await panel.getByRole("button", { name: "Done", exact: true }).click();

  // ── Link ──
  await panel.getByRole("button", { name: "Link issue" }).click();
  await panel.getByLabel("How they're linked").selectOption("BLOCKED_BY");
  await panel.getByLabel("Issue to link").fill(HK);
  await page.waitForTimeout(600); // suggestions debounce
  check(`typing ${HK} suggests it`, (await panel.getByRole("list", { name: "Matching issues" }).getByText(HK).count()) > 0);
  await panel.getByRole("button", { name: "Link", exact: true }).click();
  await panel.getByText("This issue is blocked by").waitFor({ timeout: 30_000 }).catch(() => {});
  const link = await db.ticketLink.findFirst({ where: { fromId: hidden.id, toId: task.id, type: "BLOCKS" } });
  check("linking saves one row, read from both ends", !!link && (await panel.getByText("This issue is blocked by").count()) > 0);
  await panel.getByLabel("Issue to link").fill("ZZZ-99999");
  await panel.getByRole("button", { name: "Link", exact: true }).click();
  await panel.getByRole("alert").waitFor({ timeout: 15_000 }).catch(() => {});
  check("an unknown key shows a clear error", /No issue ZZZ-99999/.test((await panel.getByRole("alert").textContent().catch(() => "")) ?? ""));
  await panel.getByRole("button", { name: "Done", exact: true }).click();

  // ── Watch ──
  const watchBtn = panel.getByRole("button", { name: /^Watch this issue/ });
  await watchBtn.click();
  // The button turns at once; the toast comes after the server saved it.
  await page.getByText("You'll be told when this issue changes").waitFor({ timeout: 15_000 }).catch(() => {});
  check("Watch adds you as a watcher", (await db.ticketWatcher.count({ where: { ticketId: task.id, userId: admin.id } })) === 1);

  // ── Description with images ──
  await panel.getByRole("button", { name: "Add a description…" }).click();
  const desc = panel.getByLabel("Issue description");
  check("the description editor offers image attach", (await panel.getByRole("button", { name: "Attach image" }).count()) > 0);
  await desc.fill("Reject card numbers that fail the Luhn check.");
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  await panel.getByText("Reject card numbers that fail the Luhn check.").waitFor({ timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(800);
  check("saving the description stores it", (await db.ticket.findUniqueOrThrow({ where: { id: task.id } })).description === "Reject card numbers that fail the Luhn check.");
  check("the comment box offers image attach", (await panel.getByLabel("Comment body").count()) > 0 && (await panel.locator('button[aria-label="Attach image"]').count()) >= 1);
  await shot(page, "w2-panel");

  // ── Cards ──
  await panel.getByRole("button", { name: "Close panel" }).click();
  await page.waitForTimeout(1000);
  const card = page.locator(`[aria-label^="${TK},"]`);
  await card.waitFor({ timeout: 30_000 }).catch(() => {});
  check("the card shows its epic", (await card.getByText(`QA-W2 Checkout revamp ${stamp}`).count()) > 0);
  check("the card shows its sub-task count", (await card.locator('[title="1 sub-tasks"]').count()) > 0);
  check("the sub-task's card names its parent", (await page.locator(`[aria-label^="${dev.key}-${sub?.number},"]`).getByText(`in ${TK}`).count()) > 0);
  await shot(page, "w2-board");

  // ── Create dialog: Epic field ──
  await page.locator("body").click({ position: { x: 5, y: 600 } });
  await page.keyboard.press("c");
  const dialog = page.getByRole("dialog", { name: "Create issue" });
  await dialog.waitFor({ timeout: 30_000 });
  await page.waitForFunction(() => !Array.from(document.querySelectorAll('[role="dialog"] option')).some((o) => o.textContent === "Loading…"), null, { timeout: 30_000 }).catch(() => {});
  const epicOpts = await dialog.getByLabel("Epic").locator("option").allTextContents();
  check("the Create dialog offers the board's epics", epicOpts.some((o) => o.includes(EK)), epicOpts.slice(0, 4).join(" | "));
  await page.keyboard.press("Escape");
  await ctx.close();

  // ── As kamal: the linked Design issue is restricted ──
  const kctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const kpage = await loginAs(kctx, "kamal");
  await kpage.goto(`${BASE}/board/${dev.id}?ticket=${task.id}`, { waitUntil: "networkidle", timeout: 240_000 });
  const kpanel = kpage.getByRole("dialog", { name: /^Issue:/ });
  await kpanel.waitFor({ timeout: 60_000 });
  await kpanel.getByText("This issue is blocked by").waitFor({ timeout: 30_000 }).catch(() => {});
  check(`kamal sees ${HK} only as restricted`, (await kpanel.getByText(/Restricted/).count()) > 0 && (await kpanel.getByText(HK).count()) > 0);
  check("kamal never sees the hidden issue's title", !(await kpage.content()).includes(`secret design brief ${stamp}`));
  await shot(kpage, "w2-restricted");
  await kctx.close();
} finally {
  await browser.close();
  const made = await db.ticket.findMany({ where: { title: { startsWith: "QA-W2" } }, select: { id: true } });
  await db.notification.deleteMany({ where: { ticketId: { in: made.map((t) => t.id) } } });
  await db.ticket.deleteMany({ where: { id: { in: made.map((t) => t.id) }, type: "SUBTASK" } });
  await db.ticket.deleteMany({ where: { id: { in: made.map((t) => t.id) } } });
  await db.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
