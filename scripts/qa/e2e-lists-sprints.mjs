/**
 * QA browser check for work flow W3 (list view, filters in the address, saved filters, bulk
 * edit, CSV export, /issues) and W4 (Scrum boards, sprints, story points, burndown), with an
 * admin and a member each in their own browser window.
 *
 *   The admin filters Dev's list by priority (the address changes), bulk-edits two issues, saves
 *   the filter for the team and exports CSV; the member opens the shared filter. The admin makes
 *   Dev a Scrum board, creates a sprint in the backlog, plans issues into it, estimates one and
 *   starts the sprint; the board then shows only the sprint. Finishing an issue moves the burndown,
 *   the Reports tab draws it, and completing the sprint sends unfinished work back to the backlog.
 *
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> QA_BASE_URL=http://localhost:3100 \
 *   QA_PASSWORD=<seed temp password> PLAYWRIGHT_MODULE=<scratch>/pw/node_modules/playwright-core/index.mjs \
 *   [QA_SHOTS=<folder for screenshots>] node scripts/qa/e2e-lists-sprints.mjs
 * Puts the board, issues and filters back afterwards. Exit 0 = all pass, 1 = a check failed, 2 = setup problem.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import { pick } from "./pick.mjs";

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
const waitFor = async (fn, ms = 10_000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = await fn(); if (v) return Date.now() - t0; } catch {} await new Promise((r) => setTimeout(r, 200)); } return -1; };

// ── setup ──
const admin = await db.user.findUniqueOrThrow({ where: { username: "admin" } });
const kamal = await db.user.findUniqueOrThrow({ where: { username: "kamal" } });
const org = admin.organizationId;
await db.user.updateMany({ where: { id: { in: [admin.id, kamal.id] } }, data: { mustChangePassword: false, isActive: true } });
const dev = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Dev Board" }, include: { columns: { orderBy: { order: "asc" } } } });
await db.user.update({ where: { id: kamal.id }, data: { role: "MEMBER", accessibleBoards: { connect: { id: dev.id } } } });
await db.sprint.deleteMany({ where: { boardId: dev.id } });
await db.savedFilter.deleteMany({ where: { name: { startsWith: "QA e2e" } } });
await db.board.update({ where: { id: dev.id }, data: { type: "KANBAN", sprintLengthDays: 14 } });
const snapshot = await db.ticket.findMany({ where: { boardId: dev.id }, select: { id: true, columnId: true, order: true, priority: true, storyPoints: true, sprintId: true, completedAt: true, rank: true } });
const open = await db.ticket.findMany({
  where: { boardId: dev.id, type: { notIn: ["EPIC", "SUBTASK"] }, column: { category: { not: "DONE" } }, workItem: { is: null } },
  orderBy: { rank: "asc" },
  take: 3,
});
if (open.length < 3) { console.error("Setup problem: Dev Board needs 3 open issues."); process.exit(2); }
// Two of them are High, so the priority filter has something to find.
await db.ticket.updateMany({ where: { id: { in: [open[0].id, open[1].id] } }, data: { priority: "HIGH" } });
await db.ticket.update({ where: { id: open[2].id }, data: { priority: "LOW" } });
const keyOf = (t) => `${dev.key}-${t.number}`;
const doneCol = dev.columns.find((c) => c.category === "DONE");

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
const shot = async (page, name) => {
  if (!SHOTS) return;
  await page.waitForTimeout(500);
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
};
const filterButton = (page, label) => page.locator('button[aria-haspopup="dialog"]', { hasText: new RegExp(`^${label}`) }).first();

try {
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const ctxK = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const [A, K] = await Promise.all([loginAs(ctxA, "admin"), loginAs(ctxK, "kamal")]);

  // ── W3: the list view ──
  await A.goto(`${BASE}/board/${dev.id}/list`, { waitUntil: "networkidle", timeout: 240_000 });
  const tabs = await A.locator('nav[aria-label="Board views"] a').allTextContents();
  check("W3: the board has Board | List | Backlog tabs (Kanban: no Reports)", tabs.join("|") === "Board|List|Backlog", tabs.join("|"));
  check("W3: the list shows the board's issues", (await A.getByRole("checkbox", { name: `Select ${keyOf(open[2])}` }).count()) === 1);

  await filterButton(A, "Priority").click();
  await A.getByRole("dialog", { name: "Filter by priority" }).getByRole("button", { name: "High" }).click();
  const urlMs = await waitFor(async () => new URL(A.url()).searchParams.get("priority") === "HIGH");
  check("W3: picking a filter puts it in the address", urlMs >= 0, A.url());
  const filtered = await waitFor(async () => (await A.getByRole("checkbox", { name: `Select ${keyOf(open[2])}` }).count()) === 0 && (await A.getByRole("checkbox", { name: `Select ${keyOf(open[0])}` }).count()) === 1);
  check("W3: the list shows only High issues", filtered >= 0);
  await A.keyboard.press("Escape");
  const shared = A.url();
  await K.goto(shared, { waitUntil: "networkidle", timeout: 240_000 });
  check("W3: the same link shows the member the same filtered list", (await K.getByRole("checkbox", { name: `Select ${keyOf(open[2])}` }).count()) === 0 && (await K.getByRole("checkbox", { name: `Select ${keyOf(open[0])}` }).count()) === 1);
  await shot(A, "w3-1-list-filtered");

  // Bulk edit
  await A.getByRole("checkbox", { name: `Select ${keyOf(open[0])}` }).click();
  await A.getByRole("checkbox", { name: `Select ${keyOf(open[1])}` }).click();
  const bar = A.getByRole("toolbar", { name: "Bulk edit" });
  check("W3: selecting issues shows the bulk bar", (await bar.textContent())?.includes("2 selected") === true);
  await shot(A, "w3-2-bulk-bar");
  await bar.getByRole("button", { name: /^Priority/ }).click();
  await A.getByRole("menuitem", { name: "Urgent" }).click();
  const bulkMs = await waitFor(async () => (await db.ticket.count({ where: { id: { in: [open[0].id, open[1].id] }, priority: "URGENT" } })) === 2);
  check("W3: bulk edit changes both issues", bulkMs >= 0, `${bulkMs} ms`);
  const logged = await db.activityLog.count({ where: { ticketId: { in: [open[0].id, open[1].id] }, action: "PRIORITY_CHANGED", toValue: "URGENT" } });
  check("W3: each issue gets its own activity entry", logged >= 2, String(logged));

  // Saved filter, shared with the team
  await A.goto(`${BASE}/board/${dev.id}/list?priority=URGENT`, { waitUntil: "networkidle" });
  await A.getByRole("button", { name: "Saved filters" }).click();
  await A.fill("#save-filter-name", "QA e2e urgent");
  await A.getByText("Share with the team").click();
  await A.getByRole("dialog", { name: "Saved filters" }).getByRole("button", { name: "Save", exact: true }).click();
  const savedMs = await waitFor(async () => !!(await db.savedFilter.findFirst({ where: { name: "QA e2e urgent", shared: true, query: "priority=URGENT" } })));
  check("W3: the filter is saved for the team", savedMs >= 0);
  await A.keyboard.press("Escape");
  await K.goto(`${BASE}/board/${dev.id}/list`, { waitUntil: "networkidle" });
  await K.getByRole("button", { name: "Saved filters" }).click();
  await K.getByRole("button", { name: /QA e2e urgent/ }).first().click();
  const applied = await waitFor(async () => new URL(K.url()).searchParams.get("priority") === "URGENT");
  check("W3: the member opens the shared filter", applied >= 0, K.url());
  await shot(K, "w3-3-shared-filter-member");

  // CSV export
  const [download] = await Promise.all([A.waitForEvent("download", { timeout: 60_000 }), A.getByRole("link", { name: "Export CSV" }).click()]);
  const file = await download.path();
  const text = file ? fs.readFileSync(file, "utf8") : "";
  check("W3: Export CSV downloads the filtered issues", text.startsWith("﻿Key,Type,Title") && text.includes(keyOf(open[0])) && !text.includes(`${keyOf(open[2])},`), download.suggestedFilename());

  // All issues
  await A.goto(`${BASE}/issues`, { waitUntil: "networkidle", timeout: 240_000 });
  check("W3: /issues lists issues across boards", (await A.getByRole("checkbox", { name: `Select ${keyOf(open[2])}` }).count()) === 1);
  await shot(A, "w3-4-all-issues");

  // ── W4: Scrum ──
  await A.goto(`${BASE}/board/${dev.id}`, { waitUntil: "networkidle" });
  await A.getByRole("button", { name: "Board settings" }).click();
  await A.getByRole("radio", { name: "Scrum" }).click();
  const scrumMs = await waitFor(async () => (await db.board.findUniqueOrThrow({ where: { id: dev.id } })).type === "SCRUM");
  check("W4: board settings switch the board to Scrum", scrumMs >= 0);
  await A.keyboard.press("Escape");
  await A.reload({ waitUntil: "networkidle" });
  check("W4: an empty Scrum board points to the backlog", (await A.getByText("No sprint is running").count()) === 1);
  const tabs2 = await A.locator('nav[aria-label="Board views"] a').allTextContents();
  check("W4: Scrum boards get a Reports tab", tabs2.includes("Reports"), tabs2.join("|"));

  await A.goto(`${BASE}/board/${dev.id}/backlog`, { waitUntil: "networkidle", timeout: 240_000 });
  await A.getByRole("button", { name: "Create sprint" }).click();
  const sprintMs = await waitFor(async () => !!(await db.sprint.findFirst({ where: { boardId: dev.id, state: "FUTURE" } })));
  check("W4: Create sprint adds a sprint", sprintMs >= 0);
  const sprint = await db.sprint.findFirstOrThrow({ where: { boardId: dev.id } });
  await A.getByText(sprint.name).first().waitFor({ timeout: 15_000 });
  for (const t of [open[0], open[1]]) {
    await A.getByRole("button", { name: `Move ${keyOf(t)} to another sprint` }).click();
    await A.getByRole("menuitem", { name: sprint.name }).click();
    await waitFor(async () => (await db.ticket.findUniqueOrThrow({ where: { id: t.id } })).sprintId === sprint.id);
  }
  check("W4: issues move into the sprint from the backlog", (await db.ticket.count({ where: { sprintId: sprint.id } })) === 2);

  // Estimate one in the issue panel
  await A.getByRole("button", { name: keyOf(open[0]), exact: true }).click();
  const points = A.getByLabel("Story points");
  await points.waitFor({ timeout: 30_000 });
  await points.fill("5");
  await points.press("Enter");
  const ptsMs = await waitFor(async () => (await db.ticket.findUniqueOrThrow({ where: { id: open[0].id } })).storyPoints === 5);
  check("W4: story points save from the issue panel", ptsMs >= 0);
  await A.keyboard.press("Escape");
  await A.waitForTimeout(800);
  await A.reload({ waitUntil: "networkidle" });
  await shot(A, "w4-1-backlog-planned");

  // Start it
  await A.getByRole("button", { name: "Start sprint" }).first().click();
  const dialog = A.getByRole("dialog", { name: `Start ${sprint.name}` });
  await dialog.getByRole("button", { name: "Start sprint" }).click();
  const startMs = await waitFor(async () => (await db.sprint.findUniqueOrThrow({ where: { id: sprint.id } })).state === "ACTIVE");
  const started = await db.sprint.findUniqueOrThrow({ where: { id: sprint.id } });
  check("W4: Start sprint makes it active and records the commitment", startMs >= 0 && started.committedIssues === 2 && started.committedPoints === 5, JSON.stringify({ i: started.committedIssues, p: started.committedPoints }));

  await K.goto(`${BASE}/board/${dev.id}`, { waitUntil: "networkidle" });
  const kBody = await K.locator("main").textContent();
  check("W4: the member's board shows the sprint and only its issues", kBody.includes(sprint.name) && kBody.includes(open[0].title) && !kBody.includes(open[2].title));
  await shot(K, "w4-2-scrum-board-member");

  // Finish one issue: the burndown drops
  await A.goto(`${BASE}/board/${dev.id}?ticket=${open[0].id}`, { waitUntil: "networkidle" });
  const status = A.getByLabel("Issue status");
  await status.waitFor({ timeout: 30_000 });
  await pick(status, doneCol.name);
  const evMs = await waitFor(async () => !!(await db.sprintEvent.findFirst({ where: { sprintId: sprint.id, ticketId: open[0].id, kind: "DONE" } })));
  check("W4: finishing an issue is recorded for the burndown", evMs >= 0);
  await A.keyboard.press("Escape");

  await A.goto(`${BASE}/board/${dev.id}/reports`, { waitUntil: "networkidle", timeout: 240_000 });
  const lines = await waitFor(async () => (await A.locator(".recharts-line").count()) >= 2);
  check("W4: the Reports tab draws the burndown and its guideline", lines >= 0);
  const summary = (await A.locator("main").textContent()) ?? "";
  check("W4: the sprint summary shows 5 points committed and 5 completed", /Committed at start\s*5/.test(summary) && /Completed\s*5/.test(summary), summary.slice(0, 200));
  await shot(A, "w4-3-reports");

  // Complete it
  await A.goto(`${BASE}/board/${dev.id}`, { waitUntil: "networkidle" });
  await A.getByRole("button", { name: "Complete sprint" }).click();
  const cdialog = A.getByRole("dialog", { name: `Complete ${sprint.name}` });
  await cdialog.getByText("isn't finished").waitFor({ timeout: 15_000 });
  await shot(A, "w4-4-complete-dialog");
  await cdialog.getByRole("button", { name: "Complete sprint" }).click();
  const doneMs = await waitFor(async () => (await db.sprint.findUniqueOrThrow({ where: { id: sprint.id } })).state === "CLOSED");
  const o1 = await db.ticket.findUniqueOrThrow({ where: { id: open[1].id } });
  const o0 = await db.ticket.findUniqueOrThrow({ where: { id: open[0].id } });
  check("W4: completing the sprint keeps done work and sends the rest to the backlog", doneMs >= 0 && o0.sprintId === sprint.id && o1.sprintId === null);
  await A.goto(`${BASE}/board/${dev.id}/reports`, { waitUntil: "networkidle" });
  check("W4: velocity shows the completed sprint", (await A.getByText("Velocity").count()) >= 1 && (await A.locator(".recharts-bar-rectangle").count()) >= 1);
  await shot(A, "w4-5-velocity");
} catch (e) {
  console.error(e);
  fail++;
} finally {
  await browser.close();
  // Put everything back.
  await db.sprint.deleteMany({ where: { boardId: dev.id } });
  for (const t of snapshot) await db.ticket.update({ where: { id: t.id }, data: { columnId: t.columnId, order: t.order, priority: t.priority, storyPoints: t.storyPoints, sprintId: null, completedAt: t.completedAt, rank: t.rank } });
  await db.board.update({ where: { id: dev.id }, data: { type: "KANBAN" } });
  await db.savedFilter.deleteMany({ where: { name: { startsWith: "QA e2e" } } });
  await db.$disconnect();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
