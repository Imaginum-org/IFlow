/**
 * QA final browser checks (round 3), in a real headless browser:
 *   K  keyboard drag on the kanban coordinateGetter: same position in the next column,
 *      ArrowUp/Down stay in the column, Escape restores (UI and DB)
 *   A  assignee-only ticket: read-only status/labels/assignees + note, comments work,
 *      close clears the URL, bogus id, board member redirect; links in calendar, overview,
 *      people/<id>, Ctrl+K search and the notification bell follow ticketHref
 *   C  Load older comments AND activity (130 comments, 70 activity rows), no duplicates after
 *      posting a new comment, an offline failure shows the panel's error
 *   D  environment page: invalid key, >128 KB value, too-big import, legacy key re-save,
 *      save/import/delete update the list; a read-only member sees no write form
 *   G  GitHub page states (unset, nonexistent repo, refresh rate limit), no api.github.com
 *   R  Reports average cycle time is never negative
 *
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> QA_BASE_URL=http://localhost:3100 \
 *   QA_PASSWORD=<seed temp password> PLAYWRIGHT_MODULE=<scratch>/pw/node_modules/playwright-core/index.mjs \
 *   [QA_ONLY=KACDGR] [QA_SHOTS=<dir>] node scripts/qa/e2e-final-checks.mjs
 * Restores what it changes. Exit 0 = all pass, 1 = a check failed, 2 = setup problem.
 */
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";

const host = (() => { try { return new URL(process.env.DATABASE_URL ?? "").hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) { console.error(`Refusing: DATABASE_URL host "${host}" is not local.`); process.exit(2); }
const BASE = process.env.QA_BASE_URL ?? "http://localhost:3100";
const PASSWORD = process.env.QA_PASSWORD;
const MOD = process.env.PLAYWRIGHT_MODULE;
const SHOTS = process.env.QA_SHOTS;
const ONLY = process.env.QA_ONLY ?? "KACDGR";
if (!PASSWORD || !MOD) { console.error("Set QA_PASSWORD and PLAYWRIGHT_MODULE."); process.exit(2); }
const { chromium } = await import(pathToFileURL(MOD).href);

const db = new PrismaClient();
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/final-${name}.png` }); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const u = (username) => db.user.findUniqueOrThrow({ where: { username } });
const [admin, kamal] = await Promise.all(["admin", "kamal"].map(u));
const org = admin.organizationId;
await db.user.updateMany({ where: { username: { in: ["admin", "kamal"] } }, data: { mustChangePassword: false, isActive: true } });
const design = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Design Board" }, include: { columns: { orderBy: { order: "asc" } } } });
const dev = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Dev Board" }, include: { columns: { orderBy: { order: "asc" } } } });
const kamalBoards = (await db.user.findUniqueOrThrow({ where: { id: kamal.id }, include: { accessibleBoards: { select: { id: true } } } })).accessibleBoards.map((b) => ({ id: b.id }));
const project = await db.project.findFirstOrThrow({ where: { organizationId: org } });
const origRepo = project.githubRepo;
const created = { tickets: [], envs: [], notes: [] };
const parkedDev = [];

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
const toasts = (page) => page.evaluate(() => [...document.querySelectorAll("[data-sonner-toast]")].map((t) => t.textContent.trim()));
const newTicket = async (data) => { const t = await db.ticket.create({ data: { organizationId: org, department: "GENERAL", createdById: admin.id, ...data } }); created.tickets.push(t.id); return t; };

try {
  // ── K: keyboard drag ──
  if (ONLY.includes("K")) {
    const [c0, c1] = dev.columns;
    const others = await db.ticket.findMany({ where: { boardId: dev.id, columnId: { in: [c0.id, c1.id] } }, select: { id: true, columnId: true, order: true } });
    parkedDev.push(...others);
    await db.ticket.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { columnId: dev.columns[2].id } });
    const mk = (title, col, order) => newTicket({ boardId: dev.id, columnId: col.id, title, order, department: dev.department });
    const A = await mk("QA-KB A", c0, 0), B = await mk("QA-KB B", c0, 1), C = await mk("QA-KB C", c0, 2);
    const X = await mk("QA-KB X", c1, 0), Y = await mk("QA-KB Y", c1, 1);
    const { ctx, page } = await login("admin");
    await page.goto(`${BASE}/board/${dev.id}`, { waitUntil: "networkidle", timeout: 240_000 });
    await page.waitForTimeout(1200);
    const live = () => page.evaluate(() => [...document.querySelectorAll('[id^="DndLiveRegion"]')].map((e) => e.textContent?.trim()).filter(Boolean).join(" | "));
    const card = (t) => page.locator(`[aria-label^="${t}. "]`).first();
    const colOrder = (colId) => db.ticket.findMany({ where: { columnId: colId, title: { startsWith: "QA-KB" } }, orderBy: [{ order: "asc" }, { id: "asc" }], select: { title: true } }).then((r) => r.map((x) => x.title.slice(6)).join(""));
    await card("QA-KB B").focus();
    await page.keyboard.press("Space"); await page.waitForTimeout(300);
    await page.keyboard.press("ArrowRight"); await page.waitForTimeout(500);
    const over = await live();
    await page.keyboard.press("Space"); await page.waitForTimeout(3500);
    check("K ArrowRight keeps the position: B (2nd) is over To Do at position 2 of 3", /QA-KB B is over .*position 2 of 3/.test(over), over);
    check("K drop saved: To Do order is X, B, Y", (await colOrder(c1.id)) === "XBY", `db=${await colOrder(c1.id)}`);
    await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(1000);
    await card("QA-KB C").focus();
    await page.keyboard.press("Space"); await page.waitForTimeout(300);
    await page.keyboard.press("ArrowDown"); await page.waitForTimeout(400);
    const atEnd = await live();
    await page.keyboard.press("ArrowUp"); await page.waitForTimeout(400);
    const up = await live();
    await page.keyboard.press("Escape"); await page.waitForTimeout(2000);
    const afterEsc = await live();
    check("K ArrowDown at the end of the column stays put (position 2 of 2)", /position 2 of 2/.test(atEnd), atEnd);
    check("K ArrowUp moves within the column (position 1 of 2)", /QA-KB C is over Backlog, position 1 of 2|over .*position 1 of 2/.test(up), up);
    const uiBacklog = await page.evaluate(() => [...document.querySelectorAll('[aria-label^="QA-KB "]')].map((e) => e.getAttribute("aria-label").slice(6, 7)).join(""));
    check("K Escape restores: DB and UI unchanged (Backlog A, C)", (await colOrder(c0.id)) === "AC" && uiBacklog.startsWith("AC"), `db=${await colOrder(c0.id)} ui=${uiBacklog} live="${afterEsc}"`);
    await ctx.close();
  }

  // ── A: assignee-only ticket ──
  if (ONLY.includes("A")) {
    await db.user.update({ where: { id: kamal.id }, data: { accessibleBoards: { disconnect: { id: design.id } } } });
    const mine = await newTicket({ boardId: design.id, columnId: design.columns[0].id, title: "QA-FINAL assigned on closed board", order: -50, department: design.department, assigneeId: kamal.id, dueDate: new Date(Date.now() + 86_400_000) });
    await db.activityLog.create({ data: { organizationId: org, ticketId: mine.id, userId: kamal.id, action: "EDITED", fromValue: "x", toValue: "QA-FINAL edit" } });
    const note = await db.notification.create({ data: { organizationId: org, userId: kamal.id, actorId: admin.id, title: "QA-FINAL notification", ticketId: mine.id } });
    created.notes.push(note.id);
    const myHref = `/my-tasks?ticket=${mine.id}`;
    const { ctx, page } = await login("kamal");
    await page.goto(`${BASE}/my-tasks`, { waitUntil: "networkidle", timeout: 240_000 });
    await page.locator(`a[href="${myHref}"]`).first().click();
    await page.waitForTimeout(3000);
    const dlg = page.getByRole("dialog").first();
    const txt = await dlg.innerText();
    check("A opens in place from My Tasks", page.url().endsWith(myHref) && txt.includes(mine.title), page.url().replace(BASE, ""));
    check("A note: 'You can see this issue because it's assigned to you'", txt.includes("You can see this issue because it’s assigned to you") || txt.includes("You can see this issue because it's assigned to you"));
    const ro = await dlg.evaluate((d) => ({
      statusSelect: !!d.querySelector('select, [role="combobox"]') && [...d.querySelectorAll("select, [role=combobox]")].some((s) => /To Do|Backlog|In Progress/.test(s.textContent ?? "")),
      assign: [...d.querySelectorAll("button")].some((b) => /^\s*Assign\s*$/.test(b.textContent ?? "")),
      labelSearch: !!d.querySelector('input[placeholder^="Search labels"]'),
      addLabel: [...d.querySelectorAll("button")].some((b) => /Add custom label/.test(b.textContent ?? "")),
    }));
    check("A status, labels and assignees are read-only", !ro.statusSelect && !ro.assign && !ro.labelSearch && !ro.addLabel, JSON.stringify(ro));
    await shot(page, "A-readonly-panel");
    const box = dlg.locator('textarea[placeholder^="Leave a comment"], [contenteditable="true"]').first();
    await box.click();
    await box.fill("QA-FINAL comment from assignee");
    await page.keyboard.press("Control+Enter");
    await page.waitForTimeout(2500);
    const posted = await db.comment.findFirst({ where: { ticketId: mine.id, body: { contains: "QA-FINAL comment from assignee" } } });
    check("A commenting works for the assignee", !!posted && (await dlg.innerText()).includes("QA-FINAL comment from assignee"));
    await page.keyboard.press("Escape"); await page.waitForTimeout(1200);
    check("A closing returns to /my-tasks with ?ticket cleared", new URL(page.url()).pathname === "/my-tasks" && !page.url().includes("ticket="), page.url().replace(BASE, ""));
    await page.goto(`${BASE}/my-tasks?ticket=cqabogus0000000000000000`, { waitUntil: "networkidle" }); await page.waitForTimeout(2000);
    const bogus = await page.locator("body").innerText();
    check("A bogus id: 'Issue not found' + 'Back to My tasks'", /Issue not found/.test(bogus) && /Back to My tasks/i.test(bogus));
    // Links elsewhere for the assignee-only user
    await page.goto(`${BASE}/calendar`, { waitUntil: "networkidle" });
    const calHref = await page.locator(`a[href*="${mine.id}"]`).first().getAttribute("href").catch(() => null);
    check("A calendar chip links to My Tasks", calHref === myHref, `href=${calHref}`);
    await page.goto(`${BASE}/overview`, { waitUntil: "networkidle" });
    const ovHrefs = await page.locator(`a[href*="${mine.id}"]`).evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    check("A overview My focus / Coming up link to My Tasks", ovHrefs.length >= 1 && ovHrefs.every((h) => h === myHref), JSON.stringify(ovHrefs));
    await page.goto(`${BASE}/people/${kamal.id}`, { waitUntil: "networkidle" });
    const pplHrefs = await page.locator(`a[href*="${mine.id}"]`).evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    check("A people/<id> recent activity links to My Tasks", pplHrefs.length >= 1 && pplHrefs.every((h) => h === myHref), JSON.stringify(pplHrefs));
    await page.goto(`${BASE}/profile`, { waitUntil: "networkidle" });
    const profHrefs = await page.locator(`a[href*="${mine.id}"]`).evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    check("A profile links (if listed) go to My Tasks", profHrefs.every((h) => h === myHref), JSON.stringify(profHrefs));
    await page.goto(`${BASE}/overview`, { waitUntil: "networkidle" });
    await page.keyboard.press("Control+k"); await page.waitForTimeout(500);
    await page.keyboard.type("QA-FINAL assigned"); await page.waitForTimeout(2500);
    const opt = page.getByRole("option", { name: /QA-FINAL assigned/ }).first();
    if (await opt.count()) await opt.click(); else await page.keyboard.press("Enter");
    await page.waitForTimeout(2500);
    check("A Ctrl+K search result opens via My Tasks", page.url().includes(myHref), page.url().replace(BASE, ""));
    await page.goto(`${BASE}/overview`, { waitUntil: "networkidle" });
    await page.locator('button[aria-label^="Notifications"]').first().click(); await page.waitForTimeout(1000);
    await page.getByText("QA-FINAL notification").first().click(); await page.waitForTimeout(3000);
    check("A notification bell opens via My Tasks", page.url().includes(myHref), page.url().replace(BASE, ""));
    await ctx.close();
    // A board member / admin is redirected to the board.
    const a2 = await login("admin");
    await a2.page.goto(`${BASE}${myHref}`, { waitUntil: "networkidle" }); await a2.page.waitForTimeout(3000);
    check("A with board access, /my-tasks?ticket= redirects to the board", a2.page.url().includes(`/board/${design.id}?ticket=${mine.id}`), a2.page.url().replace(BASE, ""));
    await a2.page.goto(`${BASE}/calendar`, { waitUntil: "networkidle" });
    const adminCal = await a2.page.locator(`a[href*="${mine.id}"]`).first().getAttribute("href").catch(() => null);
    check("A with board access, calendar links to the board", adminCal === `/board/${design.id}?ticket=${mine.id}`, `href=${adminCal}`);
    await a2.ctx.close();
  }

  // ── C: Load older comments and activity ──
  if (ONLY.includes("C")) {
    const t = await newTicket({ boardId: dev.id, columnId: dev.columns[0].id, title: "QA-FINAL history", order: -60, department: dev.department });
    const base = Date.now() - 400 * 60_000;
    await db.comment.createMany({ data: Array.from({ length: 130 }, (_, i) => ({ organizationId: org, ticketId: t.id, authorId: admin.id, body: `QA-C ${String(i).padStart(3, "0")}`, createdAt: new Date(base + i * 60_000) })) });
    await db.activityLog.createMany({ data: Array.from({ length: 70 }, (_, i) => ({ organizationId: org, ticketId: t.id, userId: admin.id, action: "MOVED", fromValue: "QA-from", toValue: `QA-A ${String(i).padStart(3, "0")}`, createdAt: new Date(base + i * 60_000) })) });
    const { ctx, page } = await login("admin");
    await page.goto(`${BASE}/board/${dev.id}?ticket=${t.id}`, { waitUntil: "networkidle", timeout: 240_000 });
    await page.waitForTimeout(2500);
    const dlg = page.getByRole("dialog").first();
    const leafs = (re) => dlg.evaluate((d, src) => { const r = new RegExp(src); return [...d.querySelectorAll("*")].filter((e) => e.children.length === 0 && r.test(e.textContent.trim())).map((e) => e.textContent.trim().match(r)[0]); }, re);
    // a new comment first, then load older: no duplicates
    const box = dlg.locator('textarea[placeholder^="Leave a comment"], [contenteditable="true"]').first();
    await box.click(); await box.fill("QA-C new"); await page.keyboard.press("Control+Enter"); await page.waitForTimeout(2500);
    async function expandAll(showRe, loadRe) {
      let clicks = 0, sawText = "";
      while (clicks < 40) {
        const reveal = dlg.getByRole("button", { name: showRe }), more = dlg.getByRole("button", { name: loadRe });
        if (await reveal.count()) await reveal.first().click();
        else if (await more.count()) { sawText = (await dlg.innerText()).match(/Showing the newest \d+ of \d+ \w+/)?.[0] ?? ""; await more.first().click(); await page.waitForTimeout(2000); }
        else break;
        clicks++; await page.waitForTimeout(200);
      }
      return sawText;
    }
    const cText = await expandAll(/^Show \d+ older comments/, /Load older comments/);
    const cs = await leafs("^QA-C (\\d{3}|new)$");
    const expectC = [...Array.from({ length: 130 }, (_, i) => `QA-C ${String(i).padStart(3, "0")}`), "QA-C new"];
    // 100 from the first load + the one just posted, of 131 in total.
    check("C comments: 'Showing the newest 101 of 131 comments.' before loading", /newest 101 of 131 comments/.test(cText), cText);
    check("C comments: all 131 in order, no duplicates, button gone", cs.join() === expectC.join() && (await dlg.getByRole("button", { name: /Load older comments/ }).count()) === 0, `n=${cs.length} first=${cs[0]} last=${cs.at(-1)}`);
    await dlg.getByRole("button", { name: /^Activity/ }).first().click(); await page.waitForTimeout(800);
    const firstAct = await leafs("QA-A \\d{3}");
    const aText = await expandAll(/^Show older activity/, /Load older activity/);
    const as = await leafs("QA-A \\d{3}");
    const sorted = [...as].sort();
    const newestFirst = as.length > 1 && as[0] > as.at(-1);
    check("C activity: first view shows the newest events", firstAct.length > 0 && (firstAct.includes("QA-A 069")), `n=${firstAct.length} sample=${firstAct.slice(0, 3)}`);
    check("C activity: 'Showing the newest 50 of N events' then Load older activity", /newest 50 of 7\d events/.test(aText), aText);
    check("C activity: all 70 QA rows, no duplicates", as.length === 70 && new Set(as).size === 70 && sorted[0] === "QA-A 000", `n=${as.length} order=${newestFirst ? "newest-first" : "oldest-first"}`);
    await shot(page, "C-activity");
    // offline failure
    await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(2500);
    const dlg2 = page.getByRole("dialog").first();
    for (let i = 0; i < 10 && (await dlg2.getByRole("button", { name: /^Show \d+ older comments/ }).count()); i++) { await dlg2.getByRole("button", { name: /^Show \d+ older comments/ }).first().click(); await page.waitForTimeout(150); }
    await ctx.setOffline(true);
    await dlg2.getByRole("button", { name: /Load older comments/ }).first().click().catch(() => {});
    await page.waitForTimeout(1500);
    const errTxt = await dlg2.innerText();
    await ctx.setOffline(false);
    check("C offline: Load older shows the panel error", /Couldn't load older comments|Couldn’t load older comments/.test(errTxt));
    await ctx.close();
  }

  // ── D: environment page errors ──
  if (ONLY.includes("D")) {
    const env = await db.environment.create({ data: { organizationId: org, name: "QA-FINAL env", projectId: project.id, createdById: admin.id, allowedUsers: { connect: { id: kamal.id } } } });
    created.envs.push(env.id);
    await db.environmentVariable.create({ data: { organizationId: org, environmentId: env.id, key: "legacy key!", value: "plain-legacy" } });
    const { ctx, page } = await login("admin");
    await page.goto(`${BASE}/environments/${env.id}`, { waitUntil: "networkidle", timeout: 240_000 });
    const name = page.getByLabel("Variable name"), value = page.getByLabel("Variable value");
    const save = page.getByRole("button", { name: /^Save$/ });
    const addVar = async (k, v) => { await name.fill(k); await value.fill(v); await save.click(); await page.waitForTimeout(2000); };
    await addVar("BAD KEY!", "x");
    let t = await toasts(page);
    check("D invalid new key: readable toast, inputs kept", t.some((x) => /letters, digits/.test(x)) && (await name.inputValue()) === "BAD KEY!", JSON.stringify(t));
    await addVar("QA_BIG", "x".repeat(130 * 1024));
    t = await toasts(page);
    check("D value over 128 KB refused readably", t.some((x) => /at most 128 KB/.test(x)) && !(await db.environmentVariable.findFirst({ where: { environmentId: env.id, key: "QA_BIG" } })), JSON.stringify(t.slice(-2)));
    await addVar("legacy key!", "resaved");
    const legacy = await db.environmentVariable.findMany({ where: { environmentId: env.id, key: "legacy key!" } });
    check("D legacy key with odd characters can be re-saved (one row, value changed)", legacy.length === 1 && legacy[0].value !== "plain-legacy", `rows=${legacy.length}`);
    await addVar("QA_OK", "1");
    check("D valid save shows in the list", (await page.locator("code", { hasText: /^QA_OK$/ }).count()) === 1);
    await page.getByRole("radio", { name: "Paste .env" }).or(page.getByRole("button", { name: "Paste .env" })).or(page.getByRole("tab", { name: "Paste .env" })).first().click();
    await page.getByLabel(".env contents").fill(Array.from({ length: 301 }, (_, i) => `QA_IMP_${i}=v`).join("\n"));
    await page.getByRole("button", { name: /Import variables/ }).click(); await page.waitForTimeout(2500);
    t = await toasts(page);
    check("D too-big import refused readably", t.some((x) => /at most 300/.test(x)) && (await db.environmentVariable.count({ where: { environmentId: env.id, key: { startsWith: "QA_IMP_" } } })) === 0, JSON.stringify(t.slice(-2)));
    await page.getByLabel(".env contents").fill("QA_IMP_A=1\nQA_IMP_B=2");
    await page.getByRole("button", { name: /Import variables/ }).click(); await page.waitForTimeout(2500);
    check("D valid import shows in the list", (await page.locator("code", { hasText: /^QA_IMP_[AB]$/ }).count()) === 2);
    const row = page.locator("li", { has: page.locator("code", { hasText: /^QA_OK$/ }) });
    await row.getByRole("button", { name: "Delete variable" }).click(); await page.waitForTimeout(500);
    await page.getByRole("dialog").getByRole("button", { name: /^Delete$/ }).click(); await page.waitForTimeout(2500);
    check("D delete removes it from the list and the DB", (await page.locator("code", { hasText: /^QA_OK$/ }).count()) === 0 && !(await db.environmentVariable.findFirst({ where: { environmentId: env.id, key: "QA_OK" } })));
    await shot(page, "D-env");
    await ctx.close();
    const k = await login("kamal");
    await k.page.goto(`${BASE}/environments/${env.id}`, { waitUntil: "networkidle" });
    const kt = await k.page.locator("main").innerText();
    check("D read-only member: 'Read only' and no write form", /Read only/.test(kt) && (await k.page.getByLabel("Variable name").count()) === 0);
    await k.ctx.close();
  }

  // ── G: GitHub states ──
  if (ONLY.includes("G")) {
    const { ctx, page } = await login("admin");
    const api = [];
    page.on("request", (r) => { if (new URL(r.url()).hostname === "api.github.com") api.push(r.url()); });
    await db.project.update({ where: { id: project.id }, data: { githubRepo: null } });
    await page.goto(`${BASE}/github`, { waitUntil: "networkidle", timeout: 240_000 }); await page.waitForTimeout(2000);
    const unsetTxt = await page.locator("main").innerText();
    await shot(page, "G-unset");
    // Admin: the empty URL field + hint is the empty state (no error); a member sees "No repository connected".
    check("G unset repo (admin): empty URL field with the paste hint, no error", (await page.getByLabel("GitHub repository URL").inputValue()) === "" && /Paste a public GitHub repository URL/.test(unsetTxt) && !/not found|Couldn't|isn't responding/.test(unsetTxt));
    const km = await login("kamal");
    await km.page.goto(`${BASE}/github`, { waitUntil: "networkidle" }); await km.page.waitForTimeout(1500);
    check("G unset repo (member): 'No repository connected'", /No repository connected/.test(await km.page.locator("main").innerText()));
    await km.ctx.close();
    await db.project.update({ where: { id: project.id }, data: { githubRepo: "qa-nonexistent-owner-zz91/qa-nonexistent-repo-zz91" } });
    await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(5000);
    check("G nonexistent repo: 'Repository not found or not public'", /Repository not found or not public/.test(await page.locator("main").innerText()));
    await shot(page, "G-notfound");
    await db.project.update({ where: { id: project.id }, data: { githubRepo: "vercel/next.js" } });
    await page.reload({ waitUntil: "networkidle" }); await page.waitForTimeout(5000);
    const ok = /vercel\/next\.js/.test(await page.locator("main").innerText()) && (await page.getByRole("button", { name: "Refresh GitHub data" }).count()) === 1;
    check("G valid repo renders with a refresh button", ok);
    let limited = false;
    for (let i = 0; i < 26 && !limited; i++) {
      const b = page.getByRole("button", { name: "Refresh GitHub data" });
      if (await b.count()) { await b.click().catch(() => {}); await page.waitForTimeout(300); }
      limited = /Too many refreshes/.test(await page.locator("main").innerText());
    }
    const body = await page.locator("main").innerText();
    check("G rapid refreshes: 'Too many refreshes' with Try again", limited && /Try again/i.test(body));
    await shot(page, "G-ratelimited");
    check("G no browser request to api.github.com in any state", api.length === 0, `${api.length} requests`);
    await ctx.close();
  }

  // ── R: Reports cycle time ──
  if (ONLY.includes("R")) {
    const { ctx, page } = await login("admin");
    for (const range of ["", "?range=7d", "?range=4w"]) {
      await page.goto(`${BASE}/reports${range}`, { waitUntil: "networkidle", timeout: 240_000 });
      const txt = await page.locator("main").innerText();
      const m = txt.match(/Average cycle time\s*\n?\s*([^\n]+)/);
      const cells = await page.evaluate(() => [...document.querySelectorAll("td, th")].map((c) => c.textContent.trim()).filter((s) => /^[-−]\s?\d/.test(s)));
      check(`R /reports${range}: average cycle time not negative`, !!m && !/^[-−]/.test(m[1].trim()), `value=${m?.[1]} negativeCells=${JSON.stringify(cells)}`);
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  await db.notification.deleteMany({ where: { OR: [{ id: { in: created.notes } }, { ticketId: { in: created.tickets } }] } });
  await db.comment.deleteMany({ where: { ticketId: { in: created.tickets } } });
  await db.activityLog.deleteMany({ where: { ticketId: { in: created.tickets } } });
  await db.ticket.deleteMany({ where: { id: { in: created.tickets } } });
  await db.environment.deleteMany({ where: { id: { in: created.envs } } });
  for (const p of parkedDev) await db.ticket.update({ where: { id: p.id }, data: { columnId: p.columnId, order: p.order } });
  await db.project.update({ where: { id: project.id }, data: { githubRepo: origRepo } });
  await db.user.update({ where: { id: kamal.id }, data: { accessibleBoards: { set: kamalBoards } } });
  await db.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
