/**
 * QA round-5 checks, live against a running dev server on a SEEDED, DISPOSABLE database:
 *   P  /pricing: the four cards' price, seat line and CTA tops line up (≤ 1 px) at 1440 and 1024
 *   H  board deep link /board/<id>?ticket=<id>: 20 loads (1440/390 × light/dracula), 0 console errors
 *   M  posting a comment in the ticket panel updates the card's comment count before the panel closes
 *      (0 → 1 → 2), and the count survives closing and a reload
 *   T  Page Tracker ticket links are decided by the server: an assignee without board access gets
 *      /my-tasks?ticket=; no access and not assigned = no link and no board/column name in the page
 *      payload, the drawer payload or the UI; Admin gets /board/; createWorkItem with a board the
 *      creator can't open = "Board not found"; the "Also show on Kanban board" list = accessible boards
 *   E  /environments for a member without access: name + "Restricted" only; payload has createdBy and
 *      _count null and no access lists
 *   L  everything this run triggered (plus a few error paths) leaves JSON log lines with event names in
 *      the dev server's log and no emails, passwords, tokens or keys (needs QA_DEV_LOG=<dev log file>)
 *
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> QA_BASE_URL=http://localhost:3100 NEXT_DIST_DIR=.next-check \
 *   QA_PASSWORD=<seed temp password> PLAYWRIGHT_MODULE=<scratch>/pw/node_modules/playwright-core/index.mjs \
 *   [QA_BROWSER_CHANNEL=msedge] [QA_ONLY=PHMTQEL] [QA_DEV_LOG=<file>] [QA_SHOTS=<dir>] node scripts/qa/e2e-round5.mjs
 * Run from the repo root (reads the server-action manifest from NEXT_DIST_DIR). Restores what it
 * changes. Exit 0 = all pass, 1 = a check failed, 2 = setup problem.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";

const host = (() => { try { return new URL(process.env.DATABASE_URL ?? "").hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) { console.error(`Refusing: DATABASE_URL host "${host}" is not local.`); process.exit(2); }
const BASE = process.env.QA_BASE_URL ?? "http://localhost:3100";
const DIST = process.env.NEXT_DIST_DIR ?? ".next";
const PASSWORD = process.env.QA_PASSWORD;
const MOD = process.env.PLAYWRIGHT_MODULE;
const ONLY = process.env.QA_ONLY ?? "PHMTQEL";
const DEV_LOG = process.env.QA_DEV_LOG;
const SHOTS = process.env.QA_SHOTS;
if (!PASSWORD || !MOD) { console.error("Set QA_PASSWORD and PLAYWRIGHT_MODULE."); process.exit(2); }
const { chromium } = await import(pathToFileURL(MOD).href);

const db = new PrismaClient();
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/r5-${name}.png` }); };
const logStart = DEV_LOG && fs.existsSync(DEV_LOG) ? fs.statSync(DEV_LOG).size : null;

// ── HTTP session + server actions (same approach as authz-probe.ts) ──
const cookieHeader = (j) => [...j].map(([k, v]) => `${k}=${v}`).join("; ");
const store = (j, res) => { for (const c of res.headers.getSetCookie()) { const [kv] = c.split(";"); const i = kv.indexOf("="); j.set(kv.slice(0, i), kv.slice(i + 1)); } };
const sessionSecrets = [];
async function httpLogin(identifier, password = PASSWORD, extraHeaders = {}) {
  const j = new Map();
  const r1 = await fetch(BASE + "/api/auth/csrf", { headers: extraHeaders }); store(j, r1);
  const { csrfToken } = await r1.json();
  sessionSecrets.push(csrfToken);
  const r2 = await fetch(BASE + "/api/auth/callback/credentials", {
    method: "POST", redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookieHeader(j), ...extraHeaders },
    body: new URLSearchParams({ csrfToken, identifier, password }),
  });
  store(j, r2);
  for (const [k, v] of j) if (/session-token|csrf-token/.test(k)) sessionSecrets.push(decodeURIComponent(v).split("|")[0]);
  return j;
}
const loggedIn = (j) => [...j.keys()].some((k) => k.includes("session-token"));
async function get(j, p) { const res = await fetch(BASE + p, { headers: j ? { cookie: cookieHeader(j) } : {}, redirect: "manual" }); return { status: res.status, body: await res.text() }; }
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
async function act(j, name, ...args) {
  const id = actionIds()[name];
  if (!id) throw new Error(`action ${name} not in manifest (open a page that imports it first)`);
  const res = await fetch(BASE + "/overview", { method: "POST", headers: { "Next-Action": id, Origin: BASE, "Content-Type": "text/plain;charset=UTF-8", Accept: "text/x-component", cookie: cookieHeader(j) }, body: JSON.stringify(args) });
  const raw = await res.text();
  const line = raw.split("\n").find((l) => l.startsWith("1:"));
  if (!line || line.startsWith("1:E")) return { threw: true, value: null, raw };
  try { return { threw: false, value: JSON.parse(line.slice(2)), raw }; } catch { return { threw: true, value: null, raw }; }
}
/** The RSC flight data embedded in a server-rendered page (what the browser receives as props). */
function flight(html) {
  let out = "";
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)) out += JSON.parse(`"${m[1]}"`);
  return out;
}
/** End index (exclusive) of the JSON object/array that starts at index `i` of `text` (balanced, string-aware). */
function valueEnd(text, i) {
  let depth = 0, inStr = false;
  for (let k = i; k < text.length; k++) {
    const c = text[k];
    if (inStr) { if (c === "\\") k++; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "{" || c === "[") depth++;
    else if ((c === "}" || c === "]") && --depth === 0) return k + 1;
  }
  return -1;
}
/** The first JSON object in `text` matched by `prefix`; the object starts at the prefix's first `{`. */
function findObject(text, prefix) {
  const i = text.indexOf(prefix);
  if (i < 0) return null;
  const start = i + prefix.indexOf("{");
  const end = valueEnd(text, start);
  return end < 0 ? null : JSON.parse(text.slice(start, end));
}
/** Every value of `"key":` in `text` that is followed by `followedBy` (e.g. the next prop's name). */
function findValues(text, key, followedBy = "") {
  const out = [];
  for (let i = text.indexOf(`"${key}":`); i >= 0; i = text.indexOf(`"${key}":`, i + 1)) {
    const start = i + key.length + 3, end = valueEnd(text, start);
    if (end > 0 && text.startsWith(followedBy, end)) { try { out.push(JSON.parse(text.slice(start, end))); } catch { /* skip */ } }
  }
  return out;
}

// ── fixtures ──
const u = (username) => db.user.findUniqueOrThrow({ where: { username } });
const [admin, kamal] = await Promise.all(["admin", "kamal"].map(u));
const org = admin.organizationId;
await db.user.updateMany({ where: { username: { in: ["admin", "kamal"] } }, data: { mustChangePassword: false, isActive: true } });
const project = await db.project.findFirstOrThrow({ where: { organizationId: org }, orderBy: { createdAt: "asc" } });
const design = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Design Board" }, include: { columns: { orderBy: { order: "asc" } } } });
const dev = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Dev Board" }, include: { columns: { orderBy: { order: "asc" } } } });
const kamalBoards = (await db.user.findUniqueOrThrow({ where: { id: kamal.id }, include: { accessibleBoards: { select: { id: true } } } })).accessibleBoards.map((b) => ({ id: b.id }));
const created = { tickets: [], pages: [], envs: [] };
const renamed = { board: null, column: null };
const restoreBoards = [];
const newTicket = async (data) => { const t = await db.ticket.create({ data: { organizationId: org, department: "GENERAL", createdById: admin.id, ...data } }); created.tickets.push(t.id); return t; };

const browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL ?? "msedge", headless: true });
async function contextFor(jar, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...opts });
  if (jar) await ctx.addCookies([...jar].map(([name, value]) => ({ name, value, url: BASE })));
  return ctx;
}

try {
  const jAdmin = await httpLogin("admin"), jKamal = await httpLogin("kamal");
  if (!loggedIn(jAdmin) || !loggedIn(jKamal)) { console.error("login failed (rate limited? wrong QA_PASSWORD?)"); process.exit(2); }

  // ── P: pricing card rows line up ──
  if (ONLY.includes("P")) {
    for (const width of [1440, 1024, 390]) {
      const ctx = await contextFor(null, { viewport: { width, height: 900 } });
      const page = await ctx.newPage();
      await page.goto(`${BASE}/pricing`, { waitUntil: "networkidle", timeout: 240_000 });
      const rows = await page.evaluate(() => {
        const section = [...document.querySelectorAll("section")].find((s) => s.children.length === 4 && [...s.children].every((c) => c.querySelector("a")));
        if (!section) return null;
        const tops = (n) => [...section.children].map((card) => Math.round(card.children[n].getBoundingClientRect().top * 10) / 10);
        return { price: tops(2), seats: tops(3), cta: tops(4), cardTops: [...section.children].map((c) => Math.round(c.getBoundingClientRect().top)), overflowX: document.documentElement.scrollWidth > window.innerWidth };
      });
      if (!rows) { check(`P ${width}: pricing cards found`, false); await ctx.close(); continue; }
      const spread = (a) => Math.max(...a) - Math.min(...a);
      if (width >= 1024) {
        for (const k of ["price", "seats", "cta"]) check(`P ${width}: ${k} tops aligned across the 4 cards (≤ 1 px)`, spread(rows[k]) <= 1, `${JSON.stringify(rows[k])}`);
      } else {
        // one column: cards stack, every element follows its card
        check(`P ${width}: cards stack in one column, no sideways scroll`, new Set(rows.cardTops).size === 4 && !rows.overflowX, `cardTops=${JSON.stringify(rows.cardTops)}`);
      }
      await shot(page, `pricing-${width}`);
      await ctx.close();
    }
  }

  // ── M + H: comment count and board hydration ──
  const tM = await newTicket({ boardId: dev.id, columnId: dev.columns[0].id, title: "QA-R5 comment count", order: -70, department: dev.department });
  if (ONLY.includes("M")) {
    const ctx = await contextFor(jAdmin);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/board/${dev.id}?ticket=${tM.id}`, { waitUntil: "networkidle", timeout: 240_000 });
    await page.waitForTimeout(2000);
    const dlg = page.getByRole("dialog").first();
    const count = () => page.evaluate((title) => {
      const card = document.querySelector(`[aria-label^="${title}. "]`);
      if (!card) return "no-card";
      const svg = card.querySelector("svg.lucide-message-square, svg[class*='message-square']");
      return svg ? (svg.parentElement?.textContent ?? "").trim() : "";
    }, tM.title);
    const before = await count();
    const post = async (text) => {
      const box = dlg.locator('textarea[placeholder^="Leave a comment"], [contenteditable="true"]').first();
      await box.click(); await box.fill(text); await page.keyboard.press("Control+Enter");
      for (let i = 0; i < 30 && !(await dlg.innerText()).includes(text); i++) await page.waitForTimeout(100);
    };
    await post("QA-R5 first");
    const after1 = await count(), open1 = await page.getByRole("dialog").count();
    await post("QA-R5 second");
    const after2 = await count(), open2 = await page.getByRole("dialog").count();
    check("M before: no comment count on the card", before === "", `before="${before}"`);
    check("M first comment: card shows 1 while the panel is still open", after1 === "1" && open1 > 0, `count="${after1}" dialogs=${open1}`);
    check("M second comment: card shows 2 while the panel is still open", after2 === "2" && open2 > 0, `count="${after2}" dialogs=${open2}`);
    await page.keyboard.press("Escape"); await page.waitForTimeout(800);
    const closed = await count();
    await page.goto(`${BASE}/board/${dev.id}`, { waitUntil: "networkidle" }); await page.waitForTimeout(1000);
    const reloaded = await count();
    const dbCount = await db.comment.count({ where: { ticketId: tM.id } });
    check("M count kept after closing and after a reload (= DB)", closed === "2" && reloaded === "2" && dbCount === 2, `closed="${closed}" reload="${reloaded}" db=${dbCount}`);
    await ctx.close();
  }
  if (ONLY.includes("H")) {
    const errs = [];
    let loads = 0;
    for (let run = 0; run < 5; run++) for (const [width, theme] of [[1440, "light"], [390, "light"], [1440, "dracula"], [390, "dracula"]]) {
      const ctx = await contextFor(jAdmin, { viewport: { width, height: 900 }, ...(width < 500 ? { isMobile: true, hasTouch: true } : {}) });
      await ctx.addInitScript((t) => localStorage.setItem("theme", t), theme);
      const page = await ctx.newPage();
      page.on("console", (m) => { if (m.type() === "error") errs.push(`${theme}-${width}: ${m.text().split("\n")[0].slice(0, 200)}`); });
      page.on("pageerror", (e) => errs.push(`${theme}-${width} pageerror: ${String(e).slice(0, 200)}`));
      await page.goto(`${BASE}/board/${dev.id}?ticket=${tM.id}`, { waitUntil: "networkidle", timeout: 240_000 });
      await page.waitForTimeout(1000);
      const panel = await page.getByRole("dialog").count();
      if (panel > 0) loads++;
      else errs.push(`${theme}-${width}: ticket panel not open`);
      await ctx.close();
    }
    check("H board ?ticket= deep link: 20 loads, panel open each time, 0 console errors", loads === 20 && errs.length === 0, `loads=${loads} errors=${errs.length}${errs.length ? " " + JSON.stringify(errs.slice(0, 4)) : ""}`);
  }

  // ── T: Page Tracker links ──
  if (ONLY.includes("T")) {
    // kamal: Dev yes, Design no. Design board and one column get unique names so a leak is unambiguous.
    await db.user.update({ where: { id: kamal.id }, data: { accessibleBoards: { disconnect: { id: design.id }, connect: { id: dev.id } } } });
    const hiddenCol = design.columns[3];
    renamed.board = design.name; renamed.column = { id: hiddenCol.id, name: hiddenCol.name };
    const SECRET_BOARD = "QA-R5 Secret Board", SECRET_COL = "QA-R5 Hidden Column";
    await db.board.update({ where: { id: design.id }, data: { name: SECRET_BOARD } });
    await db.column.update({ where: { id: hiddenCol.id }, data: { name: SECRET_COL } });
    const tA = await newTicket({ boardId: design.id, columnId: design.columns[0].id, title: "QA-R5 assigned design ticket", order: -80, department: design.department, assigneeId: kamal.id });
    const tB = await newTicket({ boardId: design.id, columnId: hiddenCol.id, title: "QA-R5 hidden design ticket", order: -80, department: design.department });
    const tD = await newTicket({ boardId: dev.id, columnId: dev.columns[0].id, title: "QA-R5 dev ticket", order: -80, department: dev.department });
    const mkPage = (name) => db.trackerPage.create({ data: { organizationId: org, projectId: project.id, name, ownerId: admin.id, createdById: admin.id, membersCanCreate: true } });
    const p1 = await mkPage("QA-R5 page without access"), p2 = await mkPage("QA-R5 page with assigned ticket");
    created.pages.push(p1.id, p2.id);
    const mkItem = (pageId, title, ticketId, workstream = "DEVELOPMENT") => db.workItem.create({ data: { organizationId: org, pageId, workstream, title, assigneeId: kamal.id, createdById: admin.id, requiresReview: false, ticketId } });
    const wB = await mkItem(p1.id, "QA-R5 item -> hidden ticket", tB.id);
    const wD = await mkItem(p1.id, "QA-R5 item -> dev ticket", tD.id);
    const wA = await mkItem(p2.id, "QA-R5 item -> assigned ticket", tA.id);

    // payloads
    const k1 = flight((await get(jKamal, `/page-tracker/${p1.id}`)).body);
    const tickB = findObject(k1, `"ticket":{"id":"${tB.id}"`);
    const tickD = findObject(k1, `"ticket":{"id":"${tD.id}"`);
    check("T member, no access, not assigned: page payload ticket has href, board and column null", !!tickB && tickB.href === null && tickB.board === null && tickB.column === null, JSON.stringify(tickB));
    check("T ... and the board and column names appear nowhere in the page payload", !k1.includes(SECRET_BOARD) && !k1.includes(SECRET_COL), `board=${k1.includes(SECRET_BOARD)} column=${k1.includes(SECRET_COL)}`);
    check("T member with board access: /board/<dev>?ticket=", tickD?.href === `/board/${dev.id}?ticket=${tD.id}`, tickD?.href);
    // PageDetailClient's props: …, boards, viewer, … (the sidebar has its own list; this is the tracker's)
    const kBoards = findValues(k1, "boards", ',"viewer":')[0] ?? null;
    check("T board list sent to the page = boards the member can open", !!kBoards && kBoards.every((b) => b.id !== design.id) && kBoards.some((b) => b.id === dev.id), JSON.stringify(kBoards?.map((b) => b.name)));
    const k2 = flight((await get(jKamal, `/page-tracker/${p2.id}`)).body);
    const tickA = findObject(k2, `"ticket":{"id":"${tA.id}"`);
    check("T assignee without board access: /my-tasks?ticket=", tickA?.href === `/my-tasks?ticket=${tA.id}`, tickA?.href);
    const a1 = flight((await get(jAdmin, `/page-tracker/${p1.id}`)).body);
    const tickBAdmin = findObject(a1, `"ticket":{"id":"${tB.id}"`);
    check("T Admin: /board/<design>?ticket= with board and column names", tickBAdmin?.href === `/board/${design.id}?ticket=${tB.id}` && tickBAdmin?.board?.name === SECRET_BOARD && tickBAdmin?.column?.name === SECRET_COL, JSON.stringify(tickBAdmin));

    // drawer payload (server action)
    const dB = await act(jKamal, "getWorkItemDetail", { workItemId: wB.id });
    const dTick = dB.value?.data?.item?.ticket;
    check("T drawer payload (no access): ticket href/board/column null, no names", !!dTick && dTick.href === null && dTick.board === null && dTick.column === null && !dB.raw.includes(SECRET_BOARD) && !dB.raw.includes(SECRET_COL), JSON.stringify(dTick));
    const dA = await act(jKamal, "getWorkItemDetail", { workItemId: wA.id });
    check("T drawer payload (assignee): /my-tasks?ticket=", dA.value?.data?.item?.ticket?.href === `/my-tasks?ticket=${tA.id}`, dA.value?.data?.item?.ticket?.href);
    const dAdm = await act(jAdmin, "getWorkItemDetail", { workItemId: wB.id });
    check("T drawer payload (Admin): /board/<design>?ticket=", dAdm.value?.data?.item?.ticket?.href === `/board/${design.id}?ticket=${tB.id}`, dAdm.value?.data?.item?.ticket?.href);

    // createWorkItem with a board the member can't open
    const base = { pageId: p1.id, workstream: "DEVELOPMENT", priority: "MEDIUM", assigneeId: kamal.id, requiresReview: false };
    const ticketsBefore = await db.ticket.count({ where: { boardId: design.id } });
    const cw = await act(jKamal, "createWorkItem", { ...base, title: "QA-R5 refused mirror", boardId: design.id });
    check("T createWorkItem with an inaccessible boardId = 'Board not found', nothing created", cw.value?.success === false && cw.value?.error === "Board not found" && (await db.ticket.count({ where: { boardId: design.id } })) === ticketsBefore && !(await db.workItem.findFirst({ where: { title: "QA-R5 refused mirror" } })), JSON.stringify(cw.value ?? cw.raw.slice(0, 120)));
    const cw2 = await act(jKamal, "createWorkItem", { ...base, title: "QA-R5 allowed mirror", boardId: dev.id });
    const mirror = await db.workItem.findFirst({ where: { title: "QA-R5 allowed mirror" }, select: { ticketId: true } });
    if (mirror?.ticketId) created.tickets.push(mirror.ticketId);
    check("T (control) createWorkItem with an accessible board works and mirrors the ticket", cw2.value?.success === true && !!mirror?.ticketId, JSON.stringify(cw2.value?.error ?? cw2.value?.success));

    // UI as the member
    const kctx = await contextFor(jKamal);
    const kp = await kctx.newPage();
    await kp.goto(`${BASE}/page-tracker/${p1.id}`, { waitUntil: "networkidle", timeout: 240_000 });
    await kp.waitForTimeout(800);
    const rowB = kp.locator("li", { hasText: wB.title }).first();
    const rowD = kp.locator("li", { hasText: wD.title }).first();
    const bLinks = await rowB.locator(`a[href*="${tB.id}"]`).count();
    const bBadge = await rowB.getByRole("img", { name: "Linked ticket (no access)" }).count();
    check("T UI row (no access): 'Linked ticket (no access)' and no ticket link", bLinks === 0 && bBadge === 1, `links=${bLinks} badge=${bBadge}`);
    check("T UI row (board access): links to the board", (await rowD.locator(`a[href="/board/${dev.id}?ticket=${tD.id}"]`).count()) === 1);
    const pageTxt = await kp.locator("main").innerText();
    check("T UI page text has no hidden board/column name", !pageTxt.includes(SECRET_BOARD) && !pageTxt.includes(SECRET_COL));
    const html1 = await kp.content();
    check("T UI DOM (incl. title/aria attributes) has no hidden board/column name", !html1.includes(SECRET_BOARD) && !html1.includes(SECRET_COL));
    check("T UI no-access icon is not a link and carries the tooltip", (await rowB.locator('[title="Linked ticket (no access)"]').count()) === 1 && (await rowB.locator('[title="Linked ticket (no access)"]').evaluate((e) => !e.closest("a"))));
    // the "Also show on Kanban board" choices
    await kp.getByRole("button", { name: /Add item|Add the first/ }).first().click();
    await kp.waitForTimeout(600);
    const opts = await kp.getByRole("dialog").locator("select").evaluateAll((sels) => {
      const s = sels.find((x) => [...x.options].some((o) => o.value === ""  && /board/i.test(o.textContent ?? "")));
      return s ? [...s.options].map((o) => o.textContent.trim()) : null;
    });
    check("T create form: board dropdown lists only accessible boards", !!opts && opts.includes("Dev Board") && !opts.includes(SECRET_BOARD), JSON.stringify(opts));
    await kp.keyboard.press("Escape"); await kp.waitForTimeout(400);
    // drawer
    await kp.goto(`${BASE}/page-tracker/${p1.id}?item=${wB.id}`, { waitUntil: "networkidle" });
    await kp.waitForTimeout(1500);
    const drawer = kp.getByRole("dialog").first();
    const dTxt = await drawer.innerText().catch(() => "");
    check("T UI drawer (no access): 'Linked ticket (no access)', no link, no names", /Linked ticket \(no access\)/.test(dTxt) && (await drawer.locator(`a[href*="${tB.id}"]`).count()) === 0 && !dTxt.includes(SECRET_BOARD) && !dTxt.includes(SECRET_COL), dTxt.slice(0, 0));
    const lockRow = await drawer.evaluate((d) => { const s = [...d.querySelectorAll("span")].find((e) => e.textContent.trim() === "Linked ticket (no access)"); const row = s?.parentElement; return row ? { lock: !!row.querySelector("svg[class*='lock']"), link: !!row.closest("a") } : null; });
    check("T UI drawer (no access): Board row shows a lock icon, not a link", !!lockRow && lockRow.lock && !lockRow.link, JSON.stringify(lockRow));
    check("T UI drawer DOM has no hidden board/column name", !(await kp.content()).includes(SECRET_BOARD) && !(await kp.content()).includes(SECRET_COL));
    await shot(kp, "tracker-drawer-noaccess");
    await kp.goto(`${BASE}/page-tracker/${p1.id}?item=${wD.id}`, { waitUntil: "networkidle" });
    await kp.waitForTimeout(1500);
    const dDev = kp.getByRole("dialog").first().locator(`a[href="/board/${dev.id}?ticket=${tD.id}"]`);
    const dDevTxt = (await dDev.count()) ? (await dDev.first().innerText()).trim() : "";
    check("T UI drawer (board access): Board row links to the board and reads 'Board · Column'", dDevTxt === `${dev.name} · ${dev.columns[0].name}`, `"${dDevTxt}"`);
    await kp.goto(`${BASE}/page-tracker/${p2.id}?item=${wA.id}`, { waitUntil: "networkidle" });
    await kp.waitForTimeout(1500);
    const dl = kp.getByRole("dialog").first().locator(`a[href="/my-tasks?ticket=${tA.id}"]`);
    check("T UI drawer (assignee): link to /my-tasks?ticket=", (await dl.count()) === 1);
    if (await dl.count()) {
      await dl.first().click();
      await kp.waitForURL((x) => x.pathname === "/my-tasks", { timeout: 30_000 }).catch(() => {});
      await kp.waitForTimeout(2500);
      const t = await kp.getByRole("dialog").first().innerText().catch(() => "");
      check("T following it opens the ticket in My Tasks", kp.url().includes(`/my-tasks?ticket=${tA.id}`) && t.includes(tA.title), kp.url().replace(BASE, ""));
    }
    await kctx.close();
    // UI as Admin
    const actx = await contextFor(jAdmin);
    const ap = await actx.newPage();
    await ap.goto(`${BASE}/page-tracker/${p1.id}`, { waitUntil: "networkidle", timeout: 240_000 });
    await ap.waitForTimeout(800);
    check("T UI Admin row links to /board/<design>?ticket=", (await ap.locator("li", { hasText: wB.title }).first().locator(`a[href="/board/${design.id}?ticket=${tB.id}"]`).count()) === 1);
    await actx.close();
  }

  // ── Q: QA-14 for Page Tracker mirror tickets (create + reassign need the assignee to open the board) ──
  if (ONLY.includes("Q")) {
    await db.user.update({ where: { id: kamal.id }, data: { accessibleBoards: { disconnect: { id: design.id }, connect: { id: dev.id } } } });
    // two non-admin people who can open Design (grant anurag for the test if needed; restored below)
    const anurag = await u("anurag");
    restoreBoards.push({ id: anurag.id, boards: (await db.user.findUniqueOrThrow({ where: { id: anurag.id }, include: { accessibleBoards: { select: { id: true } } } })).accessibleBoards.map((b) => ({ id: b.id })) });
    await db.user.update({ where: { id: anurag.id }, data: { isActive: true, accessibleBoards: { connect: { id: design.id } } } });
    const sarthak = await u("sarthak");
    restoreBoards.push({ id: sarthak.id, boards: (await db.user.findUniqueOrThrow({ where: { id: sarthak.id }, include: { accessibleBoards: { select: { id: true } } } })).accessibleBoards.map((b) => ({ id: b.id })) });
    await db.user.update({ where: { id: sarthak.id }, data: { isActive: true, accessibleBoards: { connect: { id: design.id } } } });
    const MSG = "That person can't open this board. An admin can add them in People → Manage access.";
    const pq = await db.trackerPage.create({ data: { organizationId: org, projectId: project.id, name: "QA-R5 mirror rules", ownerId: admin.id, createdById: admin.id } });
    created.pages.push(pq.id);
    await get(jAdmin, `/page-tracker/${pq.id}`); // compile the page that imports the tracker actions
    const base = { pageId: pq.id, workstream: "DESIGN", priority: "MEDIUM", requiresReview: false };
    const designTickets = () => db.ticket.count({ where: { boardId: design.id } });
    // 1. create, assignee can't open the board → refused, nothing created
    const n0 = await designTickets();
    const c1 = await act(jAdmin, "createWorkItem", { ...base, title: "QA-R5 Q1 kamal on Design", assigneeId: kamal.id, boardId: design.id });
    check("Q create: assignee without board access → assignTicket's message", c1.value?.success === false && c1.value?.error === MSG, JSON.stringify(c1.value?.error ?? c1.raw.slice(0, 120)));
    check("Q create refused: no work item and no ticket created (rolled back)", !(await db.workItem.findFirst({ where: { title: "QA-R5 Q1 kamal on Design" } })) && (await designTickets()) === n0);
    // 2. board the assignee can open → works, card assigned to them
    const c2 = await act(jAdmin, "createWorkItem", { ...base, title: "QA-R5 Q2 kamal on Dev", assigneeId: kamal.id, boardId: dev.id });
    const w2 = await db.workItem.findFirst({ where: { title: "QA-R5 Q2 kamal on Dev" }, include: { ticket: { select: { id: true, assigneeId: true, boardId: true } } } });
    if (w2?.ticket) created.tickets.push(w2.ticket.id);
    check("Q create on a board the assignee can open: works, mirror card assigned to them", c2.value?.success === true && w2?.ticket?.boardId === dev.id && w2?.ticket?.assigneeId === kamal.id, JSON.stringify(c2.value?.error ?? w2?.ticket));
    // 3. reassign an existing Design mirror to someone without access → refused; to someone with access → works
    const c3 = await act(jAdmin, "createWorkItem", { ...base, title: "QA-R5 Q3 sarthak on Design", assigneeId: sarthak.id, boardId: design.id });
    const w3 = await db.workItem.findFirst({ where: { title: "QA-R5 Q3 sarthak on Design" }, include: { ticket: { select: { id: true, assigneeId: true } } } });
    if (w3?.ticket) created.tickets.push(w3.ticket.id);
    check("Q (setup) create with an assignee who can open the board works", c3.value?.success === true && w3?.ticket?.assigneeId === sarthak.id, JSON.stringify(c3.value?.error ?? w3?.ticket));
    if (w3?.ticket) {
      const r1 = await act(jAdmin, "reassignWorkItem", { workItemId: w3.id, newAssigneeId: kamal.id, reason: "QA-R5 reassign check" });
      const after = await db.workItem.findUniqueOrThrow({ where: { id: w3.id }, include: { ticket: { select: { assigneeId: true } } } });
      check("Q reassign to someone without board access → same message", r1.value?.success === false && r1.value?.error === MSG, JSON.stringify(r1.value?.error ?? r1.raw.slice(0, 120)));
      check("Q reassign refused: item keeps assignee and version, card keeps its assignee", after.assigneeId === sarthak.id && after.version === w3.version && after.ticket?.assigneeId === sarthak.id, `item=${after.assigneeId === sarthak.id} v=${after.version}/${w3.version} card=${after.ticket?.assigneeId === sarthak.id}`);
      const r2 = await act(jAdmin, "reassignWorkItem", { workItemId: w3.id, newAssigneeId: anurag.id, reason: "QA-R5 reassign check" });
      const after2 = await db.workItem.findUniqueOrThrow({ where: { id: w3.id }, include: { ticket: { select: { assigneeId: true } } } });
      check("Q reassign to someone who can open the board works and syncs the card", r2.value?.success === true && after2.assigneeId === anurag.id && after2.ticket?.assigneeId === anurag.id && after2.version === w3.version + 1, JSON.stringify(r2.value?.error ?? r2.value?.success));
    }
    // 4. regressions: assignTicket keeps the message; items without a mirror are unaffected
    const plain = await newTicket({ boardId: design.id, columnId: design.columns[0].id, title: "QA-R5 Q plain design ticket", order: -90, department: design.department });
    const at = await act(jAdmin, "assignTicket", { ticketId: plain.id, assigneeId: kamal.id });
    check("Q regression: assignTicket on a Design ticket → the same message", at.value?.success === false && at.value?.error === MSG, JSON.stringify(at.value?.error));
    const c4 = await act(jAdmin, "createWorkItem", { ...base, title: "QA-R5 Q4 no mirror", assigneeId: sarthak.id });
    const w4 = await db.workItem.findFirst({ where: { title: "QA-R5 Q4 no mirror" } });
    const r4 = w4 ? await act(jAdmin, "reassignWorkItem", { workItemId: w4.id, newAssigneeId: kamal.id, reason: "QA-R5 reassign check" }) : null;
    check("Q regression: items without a board mirror create and reassign as before", c4.value?.success === true && !w4?.ticketId && r4?.value?.success === true && (await db.workItem.findUniqueOrThrow({ where: { id: w4.id } })).assigneeId === kamal.id, JSON.stringify(r4?.value?.error ?? c4.value?.error));
  }

  // ── E: environment list for a member without access ──
  if (ONLY.includes("E")) {
    const envA = await db.environment.create({ data: { organizationId: org, name: "QA-R5 env readable", projectId: project.id, createdById: admin.id, allowedUsers: { connect: { id: kamal.id } } } });
    const envB = await db.environment.create({ data: { organizationId: org, name: "QA-R5 env restricted", projectId: project.id, createdById: admin.id, allowedUsers: { connect: { id: admin.id } } } });
    created.envs.push(envA.id, envB.id);
    await db.environmentVariable.create({ data: { organizationId: org, environmentId: envB.id, key: "QA_R5_SECRET", value: "x" } });
    const kf = flight((await get(jKamal, "/environments")).body);
    const oB = findObject(kf, `{"id":"${envB.id}"`);
    const oA = findObject(kf, `{"id":"${envA.id}"`);
    const noLists = (o) => !o || ((!("allowedUsers" in o) || (Array.isArray(o.allowedUsers) && o.allowedUsers.length === 0)) && (!("writeUsers" in o) || (Array.isArray(o.writeUsers) && o.writeUsers.length === 0)));
    check("E payload (no access): name kept, createdBy null, _count null", !!oB && oB.name === envB.name && oB.createdBy === null && oB._count === null && oB.hasAccess === false, JSON.stringify(oB));
    check("E payload (no access): no allowedUsers / writeUsers", !!oB && noLists(oB), JSON.stringify({ allowedUsers: oB?.allowedUsers, writeUsers: oB?.writeUsers }));
    check("E payload (no access): the admin's name isn't in that object", !!oB && !JSON.stringify(oB).includes(admin.displayName));
    check("E payload (access): count and creator present", !!oA && oA.hasAccess === true && oA._count?.variables === 0 && oA.createdBy?.id === admin.id, JSON.stringify({ hasAccess: oA?.hasAccess, _count: oA?._count, createdBy: oA?.createdBy?.id }));
    const kctx = await contextFor(jKamal);
    const kp = await kctx.newPage();
    await kp.goto(`${BASE}/environments`, { waitUntil: "networkidle", timeout: 240_000 });
    await kp.waitForTimeout(800);
    const cardText = (name) => kp.evaluate((n) => {
      const el = [...document.querySelectorAll("main *")].find((e) => e.children.length === 0 && e.textContent.trim() === n);
      let c = el; while (c && !(c.classList?.contains("surface-card"))) c = c.parentElement;
      return c ? c.innerText : null;
    }, name);
    const bTxt = await cardText(envB.name), aTxt = await cardText(envA.name);
    check("E UI (no access): card shows the name and 'Restricted' only", !!bTxt && /Restricted/.test(bTxt) && !/variable/i.test(bTxt) && !bTxt.includes(admin.displayName), JSON.stringify(bTxt));
    check("E UI (access): card shows the variable count", !!aTxt && /0 variables/.test(aTxt), JSON.stringify(aTxt));
    check("E UI (no access): 'Ask an admin to give you access.' and no avatars", !!bTxt && /Ask an admin to give you access\./.test(bTxt) && (await kp.evaluate((n) => { const el = [...document.querySelectorAll("main *")].find((e) => e.children.length === 0 && e.textContent.trim() === n); let c = el; while (c && !c.classList?.contains("surface-card")) c = c.parentElement; return c ? c.querySelectorAll(".rounded-full[style*='background']").length : -1; }, envB.name)) === 0);
    const badge = await kp.evaluate((n) => {
      const el = [...document.querySelectorAll("main *")].find((e) => e.children.length === 0 && e.textContent.trim() === n);
      let c = el; while (c && !c.classList?.contains("surface-card")) c = c.parentElement;
      const b = c && [...c.querySelectorAll("*")].find((e) => /^\s*Restricted\s*$/.test(e.textContent) && e.children.length <= 1);
      if (!b) return null;
      const rgb = (s) => (s.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      return { color: rgb(getComputedStyle(b).color), bg: rgb(getComputedStyle(b).backgroundColor) };
    }, envB.name);
    const reddish = (c) => c && c.length === 3 && c[0] > c[1] + 60 && c[0] > c[2] + 60;
    check("E UI (no access): 'Restricted' badge is neutral, not red", !!badge && !reddish(badge.color) && !reddish(badge.bg), JSON.stringify(badge));
    await kp.getByText(envB.name, { exact: true }).click();
    await kp.waitForTimeout(1000);
    const toastTxt = await kp.evaluate(() => [...document.querySelectorAll("[data-sonner-toast]")].map((t) => t.textContent.trim()).join(" | "));
    check("E UI (no access): clicking the card shows the access toast and stays on /environments", /You don.t have access to this environment/.test(toastTxt) && /Ask an admin to give you access/.test(toastTxt) && new URL(kp.url()).pathname === "/environments", `${toastTxt} @ ${kp.url().replace(BASE, "")}`);
    await kp.getByText(envA.name, { exact: true }).click();
    await kp.waitForURL((x) => x.pathname === `/environments/${envA.id}`, { timeout: 30_000 }).catch(() => {});
    check("E UI (access): clicking the card opens the detail page", new URL(kp.url()).pathname === `/environments/${envA.id}`, kp.url().replace(BASE, ""));
    await shot(kp, "env-list-member");
    await kctx.close();
    const af = flight((await get(jAdmin, "/environments")).body);
    const oBa = findObject(af, `{"id":"${envB.id}"`);
    check("E Admin payload: full details for the restricted env", oBa?.hasAccess === true && oBa?._count?.variables === 1 && oBa?.allowedUsers?.length === 1, JSON.stringify({ _count: oBa?._count, allowed: oBa?.allowedUsers?.length }));
    // Admin UI: Manage access opens, Delete works
    const actx = await contextFor(jAdmin);
    const ap = await actx.newPage();
    await ap.goto(`${BASE}/environments`, { waitUntil: "networkidle", timeout: 240_000 });
    await ap.waitForTimeout(800);
    const card = ap.locator(".surface-card", { hasText: envB.name }).first();
    await card.hover();
    await card.getByRole("button", { name: "Manage access" }).click();
    await ap.waitForTimeout(600);
    const dlgTitle = await ap.getByRole("dialog").first().innerText().catch(() => "");
    check("E Admin UI: Manage access opens its dialog", /Manage access/.test(dlgTitle));
    await ap.keyboard.press("Escape"); await ap.waitForTimeout(400);
    await card.hover();
    await card.getByRole("button", { name: "Delete environment" }).click();
    await ap.waitForTimeout(400);
    await ap.getByRole("alertdialog").or(ap.getByRole("dialog")).last().getByRole("button", { name: "Delete environment" }).click();
    await ap.waitForTimeout(2000);
    check("E Admin UI: Delete removes the environment (DB and list)", !(await db.environment.findUnique({ where: { id: envB.id } })) && (await ap.locator(".surface-card", { hasText: envB.name }).count()) === 0);
    await actx.close();
  }

  // ── L: logging ──
  if (ONLY.includes("L")) {
    if (logStart === null) check("L dev log available (set QA_DEV_LOG)", false);
    else {
      // a few error paths on top of what ran above
      await httpLogin("qa-r5-nobody@example.test", "wrong-password-r5", { "x-forwarded-for": "198.51.100.77" });
      await httpLogin("kamal", "wrong-password-r5", { "x-forwarded-for": "198.51.100.78" });
      const t = await db.ticket.findFirstOrThrow({ where: { boardId: design.id } });
      await act(jKamal, "updateTicket", { ticketId: t.id, changes: { title: "QA-R5 should be refused" } });
      await act(jKamal, "getEnvironmentVariables", "cqaprobemissing000000000");
      await act(jKamal, "deleteNotebook", "not-a-cuid");
      await act(jKamal, "createWorkItem", { pageId: "cqaprobemissing000000000", workstream: "DEVELOPMENT", title: "x", assigneeId: kamal.id, requiresReview: false });
      // unexpected-error paths (log.error) fed with an email-shaped marker: the marker must not reach the log
      const MARK = "qa-r5-leak@example.test";
      for (const p of ["/github", "/expenses", `/board/${dev.id}`]) await get(jAdmin, p); // compile the pages that import these actions
      const errPaths = [
        ["createLabel", { name: [MARK] }],                        // TypeError inside the try → label.create_failed
        ["markNotificationRead", { notificationId: MARK }],      // id never reaches the log (logId)
        ["getGithubOverview", { projectId: MARK }],
        ["updateTicket", { ticketId: MARK, changes: { title: MARK } }],
        ["deleteExpense", { expenseId: MARK }],
      ];
      for (const [name, arg] of errPaths) { try { await act(jAdmin, name, arg); } catch (e) { console.log(`      (skipped ${name}: ${String(e.message).slice(0, 80)})`); } }
      // the per-network login limit with an email identifier: the warn line carries the IP only
      for (let i = 0; i < 11; i++) await httpLogin(MARK, "wrong-password-r5", { "x-forwarded-for": "198.51.100.79" });
      await new Promise((r) => setTimeout(r, 1500));
      const buf = fs.readFileSync(DEV_LOG);
      const chunk = buf.subarray(logStart).toString("utf8");
      const lines = chunk.split(/\r?\n/);
      const json = [];
      for (const l of lines) { const s = l.trim(); if (!s.startsWith("{")) continue; try { json.push(JSON.parse(s)); } catch { /* not ours */ } }
      const events = [...new Set(json.map((j) => j.event).filter(Boolean))];
      check("L JSON log lines with level + event were written", json.length > 0 && json.every((j) => typeof j.event === "string" && typeof j.level === "string" && typeof j.ts === "string"), `lines=${json.length} events=${JSON.stringify(events)}`);
      const emails = chunk.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) ?? [];
      check("L no email addresses in the log", emails.length === 0, `found=${emails.length}`);
      const secrets = [PASSWORD, "wrong-password-r5", process.env.AUTH_SECRET, process.env.ENCRYPTION_KEY, process.env.HEALTH_TOKEN, ...sessionSecrets].filter((s) => typeof s === "string" && s.length >= 8);
      const leaked = secrets.filter((s) => chunk.includes(s)).length;
      check("L no passwords, session/CSRF tokens or keys in the log", leaked === 0, `checked=${secrets.length} leaked=${leaked}`);
      check("L no raw stack traces with absolute paths in JSON lines", json.every((j) => !/[A-Z]:\\\\|[A-Z]:\/|\/Users\/|\/home\//.test(JSON.stringify(j))), "");
      check("L an unexpected error is logged at error level with a named event", json.some((j) => j.level === "error" && /_failed$/.test(j.event)), JSON.stringify(json.filter((j) => j.level === "error").map((j) => j.event)));
      check("L the login limit logs auth.login.rate_limited without the identifier", json.some((j) => j.event === "auth.login.rate_limited") && !chunk.includes("qa-r5-leak"), "");
      console.log(`      log sample events: ${events.slice(0, 20).join(", ")}`);
    }
  }
} finally {
  await browser.close();
  if (created.pages.length) await db.trackerPage.deleteMany({ where: { id: { in: created.pages } } });
  await db.workItem.deleteMany({ where: { title: { startsWith: "QA-R5" } } });
  await db.notification.deleteMany({ where: { ticketId: { in: created.tickets } } });
  await db.comment.deleteMany({ where: { ticketId: { in: created.tickets } } });
  await db.activityLog.deleteMany({ where: { ticketId: { in: created.tickets } } });
  await db.ticketAssignee.deleteMany({ where: { ticketId: { in: created.tickets } } });
  await db.ticket.deleteMany({ where: { id: { in: created.tickets } } });
  await db.environment.deleteMany({ where: { id: { in: created.envs } } });
  if (renamed.board) await db.board.update({ where: { id: design.id }, data: { name: renamed.board } });
  if (renamed.column) await db.column.update({ where: { id: renamed.column.id }, data: { name: renamed.column.name } });
  await db.user.update({ where: { id: kamal.id }, data: { accessibleBoards: { set: kamalBoards } } });
  for (const r of restoreBoards) await db.user.update({ where: { id: r.id }, data: { accessibleBoards: { set: r.boards } } });
  await db.notification.deleteMany({ where: { OR: [{ body: { contains: "QA-R5" } }, { title: { contains: "QA-R5" } }] } });
  await db.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
