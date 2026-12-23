/**
 * QA browser check for: Admin (default board access, GitHub card, audit log + CSV), import from
 * Jira CSV and Trello JSON (and re-import skips), moving an issue to another board (old key
 * still opens it), the GitHub Development panel and PR badge, the board's "move on merge"
 * switch, and scheduling / cancelling a workspace deletion in /platform.
 *
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> QA_BASE_URL=http://localhost:3100 \
 *   QA_PASSWORD=<seed temp password> PLAYWRIGHT_MODULE=<scratch>/pw/node_modules/playwright-core/index.mjs \
 *   [QA_SHOTS=<folder for screenshots>] node scripts/qa/e2e-moves-imports-admin.mjs
 * Everything it creates is removed afterwards. Exit 0 = all pass, 1 = a check failed, 2 = setup problem.
 */
import fs from "node:fs";
import os from "node:os";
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
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }); } };

const admin = await db.user.findUniqueOrThrow({ where: { username: "admin" } });
const org = admin.organizationId;
const otherOrg = await db.organization.findFirstOrThrow({ where: { id: { not: org } } });
await db.user.update({ where: { id: admin.id }, data: { mustChangePassword: false, isActive: true, isPlatformAdmin: true } });
const dev = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Dev Board" }, include: { columns: { orderBy: { order: "asc" } } } });
const design = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Design Board" }, include: { columns: { orderBy: { order: "asc" } } } });
const stamp = Date.now().toString(36).toUpperCase();
const P = `QI${stamp.slice(-5)}`; // a Jira project key unique to this run
const before = await db.organization.findUniqueOrThrow({ where: { id: org }, select: { memberBoardAccess: true, managerBoardAccess: true } });
const labelsBefore = new Set((await db.label.findMany({ where: { organizationId: org }, select: { id: true } })).map((l) => l.id));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iflow-import-"));
const jiraFile = path.join(dir, "jira.csv");
fs.writeFileSync(
  jiraFile,
  [
    "Summary,Issue key,Issue id,Issue Type,Status,Status Category,Priority,Assignee,Assignee Id,Reporter,Reporter Id,Created,Resolved,Due date,Description,Labels,Parent,Custom field (Story point estimate),Comment",
    `QA import sub-task ${stamp},${P}-3,${stamp}3,Sub-task,In Progress,In Progress,Low,${admin.displayName},a1,Ben,a2,07/Dec/23 9:00 AM,,,,,${stamp}2,,`,
    `QA import story ${stamp},${P}-2,${stamp}2,Story,Done,Done,Highest,${admin.displayName},a1,Ben,a2,06/Dec/23 10:31 AM,08/Dec/23 5:00 PM,2024-01-05,"Body, with ""quotes""",qa-imp-${stamp.toLowerCase()},${stamp}1,5,"06/Dec/23 11:00 AM;a2;Looks good; ship it"`,
    `QA import epic ${stamp},${P}-1,${stamp}1,Epic,To Do,To Do,Medium,,,Ben,a2,01/Dec/23 9:00 AM,,,,,,,`,
  ].join("\n"),
);
const trelloFile = path.join(dir, "trello.json");
const cardId = (n) => `5f00000000000000${stamp.toLowerCase().padStart(7, "0").slice(-7)}${n}`;
fs.writeFileSync(
  trelloFile,
  JSON.stringify({
    name: "QA Trello",
    lists: [{ id: "l1", name: "Doing" }, { id: "l2", name: "Done" }],
    members: [{ id: "m1", fullName: admin.displayName, username: "admin" }],
    checklists: [],
    cards: [
      { id: cardId(1), name: `QA trello card ${stamp}`, desc: "From Trello", idList: "l1", idMembers: ["m1"], labels: [{ name: "", color: "green" }] },
      { id: cardId(2), name: `QA trello done ${stamp}`, idList: "l2" },
      { id: cardId(3), name: "archived", idList: "l1", closed: true },
    ],
    actions: [{ type: "commentCard", date: "2024-01-02T00:00:00.000Z", data: { text: "Nice", card: { id: cardId(1) } }, memberCreator: { fullName: "Ben" } }],
  }),
);

const browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL ?? "msedge", headless: true });
let installation = null;
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 240_000 });
  await page.fill("#identifier", "admin");
  await page.fill("#password", PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL((x) => !x.pathname.startsWith("/login"), { timeout: 120_000 });

  // ── Admin ──────────────────────────────────────────────────────────────────────────────
  await page.goto(`${BASE}/admin`, { waitUntil: "networkidle", timeout: 240_000 });
  check("Admin shows the default board access card", await page.getByText("New Members get").isVisible());
  check(
    "Admin shows the GitHub card (Connect, or not set up on this server)",
    (await page.getByRole("link", { name: "Connect GitHub" }).count()) === 1 || (await page.getByText("GitHub isn't set up on this IFlow server yet").count()) === 1,
  );
  check("Admin links to the audit log and import", (await page.getByRole("link", { name: "Audit log" }).count()) === 1 && (await page.getByRole("link", { name: /Import from Jira or Trello/ }).count()) === 1);
  await page.getByLabel("New Members get").selectOption("DEPARTMENT");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForTimeout(1500);
  const access = await db.organization.findUniqueOrThrow({ where: { id: org }, select: { memberBoardAccess: true } });
  check("saving default access stores it", access.memberBoardAccess === "DEPARTMENT", access.memberBoardAccess);
  await shot(page, "admin");

  await page.goto(`${BASE}/admin/audit`, { waitUntil: "networkidle", timeout: 240_000 });
  check("audit log lists the default access change", (await page.getByText(/default board access/i).count()) > 0);
  await shot(page, "audit");
  const csv = await page.request.get(`${BASE}/api/admin/audit`);
  check("audit CSV downloads", csv.ok() && (csv.headers()["content-type"] ?? "").includes("text/csv") && (await csv.text()).startsWith("Time (UTC)"), String(csv.status()));

  // ── Import: Jira CSV ───────────────────────────────────────────────────────────────────
  await page.goto(`${BASE}/import?board=${dev.id}`, { waitUntil: "networkidle", timeout: 240_000 });
  await page.setInputFiles("#import-file", jiraFile);
  await page.getByText(/3\s*issues from Jira/).waitFor({ timeout: 20_000 });
  check("Jira file is read in the browser: 3 issues, 1 epic, 1 sub-task", await page.getByText(/1 epic, 1 sub-task, 1 comment/).isVisible());
  check("people are matched by name", (await page.getByLabel(`Member for ${admin.displayName}`).inputValue()) === admin.id);
  await shot(page, "import-map");
  await page.getByRole("button", { name: /^Import 3 issues$/ }).click();
  await page.getByText("Import finished").waitFor({ timeout: 60_000 });
  const imported = await db.ticket.findMany({
    where: { organizationId: org, importedFrom: { startsWith: `jira:${P}-` } },
    include: { column: true, labels: true, comments: true, parent: { select: { importedFrom: true } } },
  });
  const byRef = Object.fromEntries(imported.map((t) => [t.importedFrom, t]));
  check("3 Jira issues created on the board", imported.length === 3 && imported.every((t) => t.boardId === dev.id), String(imported.length));
  check("hierarchy kept: story under epic, sub-task under story", byRef[`jira:${P}-2`]?.parent?.importedFrom === `jira:${P}-1` && byRef[`jira:${P}-3`]?.parent?.importedFrom === `jira:${P}-2`);
  const story = byRef[`jira:${P}-2`];
  check(
    "story: Done column, urgent, 5 points, label, comment with author, assignee",
    story?.column.category === "DONE" && story.priority === "URGENT" && story.storyPoints === 5 && story.labels.length === 1 && /^Ben wrote in Jira on 6 Dec 2023:/.test(story.comments[0]?.body ?? "") && story.assigneeId === admin.id && !!story.completedAt,
  );
  await page.getByRole("button", { name: "Import another file" }).click();
  await page.setInputFiles("#import-file", jiraFile);
  await page.getByRole("button", { name: /^Import 3 issues$/ }).click();
  await page.getByText("Import finished").waitFor({ timeout: 60_000 });
  check("importing the same file again skips everything", await page.getByText(/0 issues imported, 3 skipped/).isVisible());
  const audit = await db.auditLog.findFirst({ where: { organizationId: org, action: "issues.imported" }, orderBy: { createdAt: "desc" } });
  check("the import is in the audit log", audit?.meta?.source === "jira");

  // ── Import: Trello JSON ────────────────────────────────────────────────────────────────
  await page.getByRole("button", { name: "Import another file" }).click();
  await page.setInputFiles("#import-file", trelloFile);
  await page.getByText(/2\s*cards from Trello/).waitFor({ timeout: 20_000 });
  check("Trello: archived card left out", await page.getByText(/1 archived card is left out/).isVisible());
  await page.getByRole("button", { name: /^Import 2 cards$/ }).click();
  await page.getByText("Import finished").waitFor({ timeout: 60_000 });
  const cards = await db.ticket.findMany({ where: { organizationId: org, importedFrom: { in: [`trello:${cardId(1)}`, `trello:${cardId(2)}`] } }, include: { column: true, comments: true } });
  check("2 Trello cards imported to matching columns", cards.length === 2 && cards.some((c) => c.column.category === "DONE") && cards.some((c) => c.comments.length === 1), String(cards.length));

  // ── Move an issue to another board ─────────────────────────────────────────────────────
  const epic = byRef[`jira:${P}-1`];
  const oldKey = `${dev.key}-${epic.number}`;
  await page.goto(`${BASE}/browse/${oldKey}`, { waitUntil: "networkidle", timeout: 240_000 });
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Move to another board" }).click();
  await pick(page.getByRole("dialog").getByLabel("Board"), design.name);
  await shot(page, "move-dialog");
  await page.getByRole("dialog").getByRole("button", { name: /Move issue/ }).click();
  await page.waitForTimeout(2500);
  const moved = await db.ticket.findUniqueOrThrow({ where: { id: epic.id }, select: { boardId: true, number: true } });
  check("issue moved to the Design board", moved.boardId === design.id);
  const children = await db.ticket.count({ where: { parentId: epic.id } });
  check("the epic's issues stay behind, without the epic", children === 0);
  await page.goto(`${BASE}/browse/${oldKey}`, { waitUntil: "networkidle", timeout: 240_000 });
  check("the old key still opens it (on its new board)", page.url().includes(design.id), page.url());
  const moveLog = await db.activityLog.findFirst({ where: { ticketId: epic.id, action: "BOARD_CHANGED" } });
  check("the move is in the issue's history", !!moveLog);

  // ── GitHub: Development panel, PR badge, move-on-merge switch ──────────────────────────
  installation = await db.githubInstallation.create({ data: { organizationId: org, installationId: `7${Date.now()}`.slice(0, 12), accountLogin: "qa-co", accountType: "Organization" } });
  const pr = await db.githubItem.create({
    data: { organizationId: org, installationId: installation.id, kind: "PULL_REQUEST", repo: "qa-co/app", ref: "42", title: `QA PR for ${dev.key}-${story.number}`, url: "https://github.com/qa-co/app/pull/42", state: "MERGED", author: "octo", happenedAt: new Date() },
  });
  await db.githubItemIssue.create({ data: { organizationId: org, itemId: pr.id, ticketId: story.id } });
  await page.goto(`${BASE}/browse/${dev.key}-${story.number}`, { waitUntil: "networkidle", timeout: 240_000 });
  await page.getByText("Development").first().waitFor({ timeout: 20_000 });
  check("Development panel lists the merged PR", (await page.getByText(/#42 QA PR for/).count()) > 0 && (await page.getByText("Merged", { exact: true }).count()) > 0);
  check("issue panel says where it was imported from", (await page.getByText(`Imported from Jira ${P}-2`).count()) > 0);
  await shot(page, "development");

  await page.goto(`${BASE}/admin`, { waitUntil: "networkidle", timeout: 240_000 });
  check("Admin lists the connected GitHub account", (await page.getByText("qa-co").count()) > 0 || (await page.getByText("GitHub isn't set up").count()) > 0);
  await page.goto(`${BASE}/issues?board=${dev.id}`, { waitUntil: "networkidle", timeout: 240_000 }).catch(() => undefined);

  // ── Platform: schedule and cancel a workspace deletion ─────────────────────────────────
  await page.goto(`${BASE}/platform/orgs/${otherOrg.id}`, { waitUntil: "networkidle", timeout: 240_000 });
  await page.getByLabel(`Type ${otherOrg.slug} to confirm`).fill(otherOrg.slug);
  await shot(page, "platform-delete");
  await page.getByRole("button", { name: /Schedule deletion/ }).click();
  await page.getByText(/Will be deleted on/).waitFor({ timeout: 20_000 });
  const closed = await db.organization.findUniqueOrThrow({ where: { id: otherOrg.id } });
  const days = closed.deletionScheduledAt ? Math.round((closed.deletionScheduledAt.getTime() - Date.now()) / 86_400_000) : -1;
  check("scheduling closes the workspace, 30 days out", closed.status === "CLOSED" && days === 30 && closed.statusBeforeDeletion === otherOrg.status, `${closed.status} ${days}`);
  await shot(page, "platform-scheduled");
  await page.getByRole("button", { name: /Cancel deletion and reopen/ }).click();
  await page.getByText(/Schedule deletion/).waitFor({ timeout: 20_000 });
  const reopened = await db.organization.findUniqueOrThrow({ where: { id: otherOrg.id } });
  check("cancelling reopens it as it was", reopened.status === otherOrg.status && !reopened.deletionScheduledAt && !reopened.statusBeforeDeletion);
} catch (e) {
  fail++;
  console.error("ERROR", e);
} finally {
  await browser.close();
  // Clean up everything this run made.
  const ours = await db.ticket.findMany({
    where: { organizationId: org, OR: [{ importedFrom: { startsWith: `jira:${P}-` } }, { importedFrom: { in: [`trello:${cardId(1)}`, `trello:${cardId(2)}`] } }] },
    select: { id: true },
  });
  await db.ticket.deleteMany({ where: { id: { in: ours.map((t) => t.id) }, parentId: { not: null } } });
  await db.ticket.deleteMany({ where: { id: { in: ours.map((t) => t.id) } } });
  await db.label.deleteMany({ where: { organizationId: org, id: { notIn: [...labelsBefore] } } });
  if (installation) await db.githubInstallation.delete({ where: { id: installation.id } }).catch(() => undefined);
  await db.organization.update({ where: { id: org }, data: before });
  await db.organization.update({ where: { id: otherOrg.id }, data: { status: otherOrg.status, deletionScheduledAt: null, statusBeforeDeletion: null } });
  await db.user.update({ where: { id: admin.id }, data: { isPlatformAdmin: false } });
  await db.$disconnect();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
