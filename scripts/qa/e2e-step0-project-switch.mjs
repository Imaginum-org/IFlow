/**
 * QA browser check for work-flow Step 0: opening a board that belongs to another project
 * (from My Tasks, a notification or a pasted link) switches the active project, so the
 * sidebar lists that project's boards.
 *
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> QA_BASE_URL=http://localhost:3100 \
 *   QA_PASSWORD=<seed temp password> PLAYWRIGHT_MODULE=<scratch>/pw/node_modules/playwright-core/index.mjs \
 *   node scripts/qa/e2e-step0-project-switch.mjs
 * Creates a second project with one board and deletes it afterwards.
 * Exit 0 = all pass, 1 = a check failed, 2 = setup problem.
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
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };

const admin = await db.user.findUniqueOrThrow({ where: { username: "admin" } });
const org = admin.organizationId;
await db.user.update({ where: { id: admin.id }, data: { mustChangePassword: false, isActive: true } });
const first = await db.project.findFirstOrThrow({ where: { organizationId: org }, orderBy: { createdAt: "asc" } });
const firstBoard = await db.board.findFirstOrThrow({ where: { projectId: first.id } });
const stamp = Date.now().toString(36);
const other = await db.project.create({ data: { organizationId: org, name: `QA-S0 Other ${stamp}`, slug: `qa-s0-other-${stamp}` } });
const otherBoard = await db.board.create({
  data: {
    organizationId: org, projectId: other.id, name: `QA-S0 Board ${stamp}`, slug: `qa-s0-board-${stamp}`, department: "GENERAL",
    columns: { create: [
      { organizationId: org, name: "To Do", order: 0, category: "TODO" },
      { organizationId: org, name: "Done", order: 1, category: "DONE" },
    ] },
  },
});

const browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL ?? "msedge", headless: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 240_000 });
  await page.fill("#identifier", "admin");
  await page.fill("#password", PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL((x) => !x.pathname.startsWith("/login"), { timeout: 120_000 });

  // Start in the first project: its board is in the sidebar, the other project's isn't.
  await page.goto(`${BASE}/board/${firstBoard.id}`, { waitUntil: "networkidle", timeout: 240_000 });
  const otherLink = `a[href="/board/${otherBoard.id}"]`;
  check("sidebar starts on the first project (other project's board not listed)", (await page.locator(otherLink).count()) === 0);

  // Open the other project's board directly, as a link from My Tasks or a notification would.
  await page.goto(`${BASE}/board/${otherBoard.id}`, { waitUntil: "networkidle", timeout: 240_000 });
  let switched = false;
  for (let i = 0; i < 40 && !switched; i++) {
    const cookie = (await ctx.cookies()).find((c) => c.name === "iflow_active_project");
    switched = cookie?.value === other.id && (await page.locator(otherLink).count()) > 0;
    if (!switched) await page.waitForTimeout(500);
  }
  const cookie = (await ctx.cookies()).find((c) => c.name === "iflow_active_project");
  check("opening the other project's board switches the active project cookie", cookie?.value === other.id, `cookie=${cookie?.value ?? "none"}`);
  check("the sidebar now lists the other project's board", (await page.locator(otherLink).count()) > 0);
  check("the first project's board is no longer in the sidebar", (await page.locator(`a[href="/board/${firstBoard.id}"]`).count()) === 0);

  // Back to the first project's board: it switches back.
  await page.goto(`${BASE}/board/${firstBoard.id}`, { waitUntil: "networkidle", timeout: 240_000 });
  let back = false;
  for (let i = 0; i < 40 && !back; i++) {
    back = ((await ctx.cookies()).find((c) => c.name === "iflow_active_project")?.value === first.id);
    if (!back) await page.waitForTimeout(500);
  }
  check("opening a first-project board switches back", back);
  await ctx.close();
} finally {
  await browser.close();
  await db.project.delete({ where: { id: other.id } });
  await db.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
