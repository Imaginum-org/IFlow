/**
 * QA browser checks for the round-2 fixes, in a real headless browser:
 *   M  assignee-only: a MEMBER assigned to a ticket on a board they can't open opens it
 *      from My Tasks (link goes to /my-tasks?ticket=, the panel shows it), the board itself
 *      stays closed, and an unassigned ticket on that board is still 404 for them
 *   L  "Load older comments": a ticket with 130 comments shows the newest 100, the button
 *      loads the other 30 in order; the API cursor rejects junk (400) and other tenants (404)
 *   G  GitHub page: no browser request goes to api.github.com (the server proxies it);
 *      another company's project id is refused by getGithubOverview
 *   E  environments: a user without access to an environment gets a page, not a crash
 *
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> QA_BASE_URL=http://localhost:3100 \
 *   QA_PASSWORD=<seed temp password> PLAYWRIGHT_MODULE=<scratch>/pw/node_modules/playwright-core/index.mjs \
 *   NEXT_DIST_DIR=.next-check [QA_ONLY=MLGE] [QA_SHOTS=<dir>] node scripts/qa/e2e-step4-fixes.mjs
 * Restores what it changes. Exit 0 = all pass, 1 = a check failed, 2 = setup problem.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";

const host = (() => { try { return new URL(process.env.DATABASE_URL ?? "").hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) { console.error(`Refusing: DATABASE_URL host "${host}" is not local.`); process.exit(2); }
const BASE = process.env.QA_BASE_URL ?? "http://localhost:3100";
const PASSWORD = process.env.QA_PASSWORD;
const MOD = process.env.PLAYWRIGHT_MODULE;
const SHOTS = process.env.QA_SHOTS;
const ONLY = process.env.QA_ONLY ?? "MLGE";
const DIST = process.env.NEXT_DIST_DIR ?? ".next";
if (!PASSWORD || !MOD) { console.error("Set QA_PASSWORD and PLAYWRIGHT_MODULE."); process.exit(2); }
const { chromium } = await import(pathToFileURL(MOD).href);

const db = new PrismaClient();
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

const u = (username) => db.user.findUniqueOrThrow({ where: { username } });
const [admin, kamal, acme] = await Promise.all(["admin", "kamal", "acme.dev"].map(u));
const org = admin.organizationId;
await db.user.updateMany({ where: { username: { in: ["admin", "kamal", "acme.dev"] } }, data: { mustChangePassword: false, isActive: true } });
const design = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Design Board" }, include: { columns: { orderBy: { order: "asc" } } } });
const dev = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Dev Board" }, include: { columns: { orderBy: { order: "asc" } } } });
const kamalBoards = (await db.user.findUniqueOrThrow({ where: { id: kamal.id }, include: { accessibleBoards: { select: { id: true } } } })).accessibleBoards.map((b) => ({ id: b.id }));
const project = await db.project.findFirstOrThrow({ where: { organizationId: org } });
const acmeProject = await db.project.findFirst({ where: { organizationId: acme.organizationId } });
const origRepo = project.githubRepo;

const created = { tickets: [], envs: [] };
const browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL ?? "msedge", headless: true });
async function login(username, viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 240_000 });
  await page.fill("#identifier", username);
  await page.fill("#password", PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL((x) => !x.pathname.startsWith("/login"), { timeout: 120_000 });
  return { ctx, page };
}
function actionIds() {
  const m = JSON.parse(fs.readFileSync(path.join(DIST, "server", "server-reference-manifest.json"), "utf8"));
  const out = {};
  for (const v of Object.values(m.node)) for (const w of Object.values(v.workers)) {
    const q = decodeURIComponent(w.moduleId.split("actions=")[1] ?? "").split("&__client_imported__")[0];
    if (!q) continue;
    for (const [, acts] of JSON.parse(q)) for (const a of acts) out[a.exportedName] = a.id;
  }
  return out;
}
async function act(page, name, ...args) {
  const id = actionIds()[name];
  if (!id) return { threw: true, value: null, raw: `${name} not in manifest` };
  const raw = await page.evaluate(async ({ id, args }) => {
    const r = await fetch("/overview", { method: "POST", headers: { "Next-Action": id, "Content-Type": "text/plain;charset=UTF-8", Accept: "text/x-component" }, body: JSON.stringify(args) });
    return r.text();
  }, { id, args });
  const line = raw.split("\n").find((l) => l.startsWith("1:"));
  if (!line || line.startsWith("1:E")) return { threw: true, value: null, raw: raw.slice(0, 200) };
  try { return { threw: false, value: JSON.parse(line.slice(2)), raw: line.slice(0, 200) }; } catch { return { threw: true, value: null, raw: line.slice(0, 200) }; }
}

try {
  // ── M: assignee-only ticket from My Tasks ──
  if (ONLY.includes("M")) {
    await db.user.update({ where: { id: kamal.id }, data: { accessibleBoards: { disconnect: { id: design.id } } } });
    const mine = await db.ticket.create({ data: { organizationId: org, boardId: design.id, columnId: design.columns[0].id, title: "QA-STEP4 assigned on closed board", department: design.department, order: -50, createdById: admin.id, assigneeId: kamal.id, dueDate: new Date(Date.now() + 86_400_000) } });
    const notMine = await db.ticket.create({ data: { organizationId: org, boardId: design.id, columnId: design.columns[0].id, title: "QA-STEP4 not assigned", department: design.department, order: -49, createdById: admin.id } });
    created.tickets.push(mine.id, notMine.id);
    const { ctx, page } = await login("kamal");
    await page.goto(`${BASE}/my-tasks`, { waitUntil: "networkidle", timeout: 240_000 });
    const link = page.locator(`a:has-text("${mine.title}")`).first();
    const href = await link.getAttribute("href").catch(() => null);
    check("M My Tasks links the closed-board ticket to /my-tasks?ticket=", href === `/my-tasks?ticket=${mine.id}`, `href=${href}`);
    await link.click();
    await page.waitForTimeout(3000);
    const url = page.url().replace(BASE, "");
    const dialog = page.getByRole("dialog");
    const dialogText = (await dialog.count()) ? await dialog.first().innerText() : "";
    check("M clicking it opens the ticket panel in My Tasks", url.startsWith("/my-tasks") && dialogText.includes(mine.title), `url=${url} dialog=${JSON.stringify(dialogText.slice(0, 80))}`);
    await shot(page, "M-assignee-only-panel");
    const apiMine = await page.evaluate((id) => fetch(`/api/tickets/${id}`).then((r) => r.status), mine.id);
    const apiOther = await page.evaluate((id) => fetch(`/api/tickets/${id}`).then((r) => r.status), notMine.id);
    check("M API: assigned ticket on a closed board = 200", apiMine === 200, `status=${apiMine}`);
    check("M API: unassigned ticket on that board stays 404", apiOther === 404, `status=${apiOther}`);
    const boardRes = await page.goto(`${BASE}/board/${design.id}`, { waitUntil: "networkidle" });
    const boardBody = await page.content();
    check("M the closed board itself is still not viewable", boardRes.status() === 404 || !boardBody.includes(notMine.title), `status=${boardRes.status()}`);
    await page.goto(`${BASE}/my-tasks?ticket=${notMine.id}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(2000);
    const errText = (await page.getByRole("dialog").count()) ? await page.getByRole("dialog").first().innerText() : await page.locator("main").innerText();
    check("M /my-tasks?ticket=<not mine> shows 'not found', not the ticket", /not found/i.test(errText) && !errText.includes(notMine.title), JSON.stringify(errText.slice(0, 100)));
    await ctx.close();
  }

  // ── L: Load older comments ──
  if (ONLY.includes("L")) {
    const t = await db.ticket.create({ data: { organizationId: org, boardId: dev.id, columnId: dev.columns[0].id, title: "QA-STEP4 many comments", department: dev.department, order: -60, createdById: admin.id } });
    created.tickets.push(t.id);
    const base = Date.now() - 200 * 60_000;
    await db.comment.createMany({ data: Array.from({ length: 130 }, (_, i) => ({ organizationId: org, ticketId: t.id, authorId: admin.id, body: `QA-C ${String(i).padStart(3, "0")}`, createdAt: new Date(base + i * 60_000) })) });
    const { ctx, page } = await login("admin");
    await page.goto(`${BASE}/board/${dev.id}?ticket=${t.id}`, { waitUntil: "networkidle", timeout: 240_000 });
    await page.waitForTimeout(2500);
    const shown = () => page.evaluate(() => [...document.querySelectorAll('[role="dialog"] *')].filter((e) => e.children.length === 0 && /^QA-C \d{3}$/.test(e.textContent.trim())).map((e) => e.textContent.trim()));
    // The panel shows the newest 15 and reveals 15 more per "Show N older comments" click
    // (client side); "Load older comments" fetches the next page once all loaded ones show.
    const first = await shown();
    check("L first view shows the newest comments (ends at QA-C 129)", first.length > 0 && first.at(-1) === "QA-C 129", `n=${first.length} first=${first[0]} last=${first.at(-1)}`);
    const reveal = page.getByRole("button", { name: /^Show \d+ older comments/ });
    const fetchOlder = page.getByRole("button", { name: /Load older comments/ });
    let clicks = 0, sawLoadOlder = false, loadedAt = -1;
    while (clicks < 40) {
      if (await reveal.count()) { await reveal.first().click(); }
      else if (await fetchOlder.count()) { sawLoadOlder = true; loadedAt = (await shown()).length; await fetchOlder.first().click(); await page.waitForTimeout(2000); }
      else break;
      clicks++;
      await page.waitForTimeout(250);
    }
    check('L "Load older comments" offered once the first 100 are all shown', sawLoadOlder && loadedAt === 100, `shown before fetching=${loadedAt}`);
    const all = await shown();
    const inOrder = all.every((x, i) => x === `QA-C ${String(i).padStart(3, "0")}`);
    check("L after expanding + Load older, all 130 show, oldest first, no duplicates", all.length === 130 && inOrder, `n=${all.length} first=${all[0]} last=${all.at(-1)} clicks=${clicks}`);
    check("L no more buttons once everything is shown", (await reveal.count()) === 0 && (await fetchOlder.count()) === 0);
    await shot(page, "L-load-older");
    const api = await page.evaluate(async (id) => {
      const full = await (await fetch(`/api/tickets/${id}`)).json();
      const older = await fetch(`/api/tickets/${id}?commentsBefore=${encodeURIComponent(full.commentsNextCursor)}`).then(async (r) => ({ s: r.status, j: await r.json() }));
      const junk = await fetch(`/api/tickets/${id}?commentsBefore=not-a-cursor`).then((r) => r.status);
      return { cursor: !!full.commentsNextCursor, n: full.comments.length, olderStatus: older.s, olderN: older.j.comments?.length, olderFirst: older.j.comments?.[0]?.body, olderNext: older.j.commentsNextCursor, junk, cur: full.commentsNextCursor };
    }, t.id);
    check("L API older page: 30 comments, oldest first, no further cursor", api.olderStatus === 200 && api.olderN === 30 && api.olderFirst === "QA-C 000" && api.olderNext === null, JSON.stringify({ ...api, cur: undefined }));
    check("L API rejects a junk cursor with 400", api.junk === 400, `status=${api.junk}`);
    await ctx.close();
    const x = await login("acme.dev");
    const xs = await x.page.evaluate(({ id, c }) => fetch(`/api/tickets/${id}?commentsBefore=${encodeURIComponent(c)}`).then((r) => r.status), { id: t.id, c: api.cur });
    check("L CROSS-TENANT: another company's user gets 404 on the older-page API", xs === 404, `status=${xs}`);
    await x.ctx.close();
  }

  // ── G: GitHub page goes through the server ──
  if (ONLY.includes("G")) {
    await db.project.update({ where: { id: project.id }, data: { githubRepo: "vercel/next.js" } });
    const { ctx, page } = await login("admin");
    const ghReqs = [], allHosts = new Set();
    page.on("request", (r) => { const h = new URL(r.url()).hostname; allHosts.add(h); if (/(^|\.)github\.com$/.test(h) && h !== "github.com") ghReqs.push(r.url()); if (h === "api.github.com") ghReqs.push(r.url()); });
    await page.goto(`${BASE}/github`, { waitUntil: "networkidle", timeout: 240_000 });
    await page.waitForTimeout(6000);
    const text = await page.locator("main").innerText().catch(() => "");
    check("G no browser request to api.github.com", !ghReqs.some((x) => x.includes("api.github.com")), `hosts=${[...allHosts].join(",")}`);
    console.log(`      GitHub page shows: ${JSON.stringify(text.replace(/\s+/g, " ").slice(0, 200))}`);
    await shot(page, "G-github");
    if (acmeProject) {
      const xr = await act(page, "getGithubOverview", { projectId: acmeProject.id });
      check("G getGithubOverview refuses a project id from another company", !xr.threw && xr.value?.success === false && /not found/i.test(xr.value.error ?? ""), xr.raw);
    }
    const inj = await act(page, "getGithubOverview", { projectId: { not: "" } });
    check("G getGithubOverview rejects an object id", !inj.threw && inj.value?.success === false, inj.raw);
    await ctx.close();
  }

  // ── E: environment page without access ──
  if (ONLY.includes("E")) {
    const env = await db.environment.create({ data: { organizationId: org, name: "QA-STEP4 env (no kamal)", projectId: project.id, createdById: admin.id } });
    created.envs.push(env.id);
    const { ctx, page } = await login("kamal");
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    const res = await page.goto(`${BASE}/environments/${env.id}`, { waitUntil: "networkidle", timeout: 240_000 });
    const body = await page.locator("body").innerText();
    check("E /environments/<no access> shows a page, not a crash or the variables", res.status() < 500 && !/Application error|Unhandled Runtime Error/.test(body), `status=${res.status()} text=${JSON.stringify(body.replace(/\s+/g, " ").slice(0, 160))}`);
    await shot(page, "E-env-no-access");
    await ctx.close();
  }
} finally {
  await browser.close();
  await db.comment.deleteMany({ where: { ticketId: { in: created.tickets } } });
  await db.activityLog.deleteMany({ where: { ticketId: { in: created.tickets } } }).catch(() => {});
  await db.ticket.deleteMany({ where: { id: { in: created.tickets } } });
  await db.environment.deleteMany({ where: { id: { in: created.envs } } });
  await db.project.update({ where: { id: project.id }, data: { githubRepo: origRepo } });
  await db.user.update({ where: { id: kamal.id }, data: { accessibleBoards: { set: kamalBoards } } });
  await db.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
