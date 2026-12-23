/**
 * QA browser check for Version 2.0 chat and company branding, with two people signed in side
 * by side: an admin and a member, each in their own browser window.
 *
 *   The admin names the workspace, uploads a logo and picks a colour; both see "<company> on IFlow".
 *   In #general the admin posts (with an issue key); the member sees it arrive and the issue preview,
 *   reacts, and replies in a thread; the admin sees both. The member @mentions the admin, then sends
 *   a direct message, and the admin gets the toast. A private channel stays invisible to the member.
 *   A message becomes an issue, and the project's channel shows the new issue to both.
 *
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> QA_BASE_URL=http://localhost:3100 \
 *   QA_PASSWORD=<seed temp password> PLAYWRIGHT_MODULE=<scratch>/pw/node_modules/playwright-core/index.mjs \
 *   [QA_SHOTS=<folder for screenshots>] [QA_EXPECT_LIVE=1] node scripts/qa/e2e-chat-branding.mjs
 * QA_EXPECT_LIVE=1 when the realtime service runs too: messages must then arrive within 3 s
 * (without it they arrive by polling, within about 5 s).
 * Puts the company's name, logo and colour back afterwards and removes what it created.
 * Exit 0 = all pass, 1 = a check failed, 2 = setup problem.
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
const LIVE = process.env.QA_EXPECT_LIVE === "1";
if (!PASSWORD || !MOD) { console.error("Set QA_PASSWORD and PLAYWRIGHT_MODULE."); process.exit(2); }
const { chromium } = await import(pathToFileURL(MOD).href);

const db = new PrismaClient();
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const waitFor = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = await fn(); if (v) return Date.now() - t0; } catch {} await new Promise((r) => setTimeout(r, 150)); } return -1; };

// ── setup ──
const admin = await db.user.findUniqueOrThrow({ where: { username: "admin" } });
const kamal = await db.user.findUniqueOrThrow({ where: { username: "kamal" } });
const org = admin.organizationId;
await db.user.updateMany({ where: { id: { in: [admin.id, kamal.id] } }, data: { mustChangePassword: false, isActive: true } });
const dev = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Dev Board" } });
const design = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Design Board" } });
await db.user.update({ where: { id: kamal.id }, data: { role: "MEMBER", accessibleBoards: { connect: { id: dev.id }, disconnect: { id: design.id } } } });
const devTicket = await db.ticket.findFirstOrThrow({ where: { boardId: dev.id }, orderBy: { number: "asc" } });
const devKey = `${dev.key}-${devTicket.number}`;
const orgBefore = await db.organization.findUniqueOrThrow({ where: { id: org }, select: { name: true, logoVersion: true, brandColor: true } });
const logoBefore = await db.organizationLogo.findUnique({ where: { organizationId: org } });
const stamp = Date.now().toString(36);
const COMPANY = "Northwind Labs";
const dmKey = [admin.id, kamal.id].sort().join(":");
const dmBefore = await db.channel.findFirst({ where: { organizationId: org, dmKey } });
const startedAt = new Date();
await db.channel.deleteMany({ where: { organizationId: org, name: { startsWith: "qa-e2e-" } } });
// A channel that hears about Dev's issues, with both people in it.
const updates = await db.channel.create({
  data: { organizationId: org, kind: "PUBLIC", name: `qa-e2e-dev-${stamp}`, topic: "Dev board updates", projectId: dev.projectId, createdById: admin.id, members: { create: [{ organizationId: org, userId: admin.id }, { organizationId: org, userId: kamal.id }] } },
});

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
const shots = [];
const pair = async (name, A, K) => {
  if (!SHOTS) return;
  await A.waitForTimeout(600);
  const a = await A.screenshot(), k = await K.screenshot();
  shots.push({ name, a: a.toString("base64"), k: k.toString("base64") });
};
const hover = async (page, id) => { await page.locator(`#m-${id}`).hover(); };
const send = async (page, label, text) => {
  const box = page.getByRole("textbox", { name: label });
  await box.click();
  await box.fill(text);
  await box.press("Enter");
};

try {
  const ctxA = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const ctxK = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const [A, K] = await Promise.all([loginAs(ctxA, "admin"), loginAs(ctxK, "kamal")]);
  // Each window's live connection to the realtime service (when it runs).
  const live = new Map();
  for (const [who, p] of [["A", A], ["K", K]]) p.on("websocket", (ws) => { if (!ws.url().includes("/api/")) { live.set(who, ws); ws.on("close", () => live.get(who) === ws && live.delete(who)); } });

  // ── Branding: "Northwind Labs on IFlow" ──
  await A.goto(`${BASE}/admin`, { waitUntil: "networkidle", timeout: 240_000 });
  await A.getByLabel("Company name").fill(COMPANY);
  await A.getByLabel("Custom colour").fill("#0F766E");
  // A made-up logo, drawn in the browser: a teal tile with a white compass point.
  const logoData = await A.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const g = c.getContext("2d");
    g.fillStyle = "#0F766E"; g.beginPath(); g.roundRect(0, 0, 256, 256, 56); g.fill();
    g.fillStyle = "#ffffff"; g.beginPath(); g.moveTo(128, 36); g.lineTo(162, 128); g.lineTo(128, 220); g.lineTo(94, 128); g.closePath(); g.fill();
    g.fillStyle = "#99F6E4"; g.beginPath(); g.moveTo(128, 36); g.lineTo(162, 128); g.lineTo(128, 128); g.closePath(); g.fill();
    return c.toDataURL("image/png").split(",")[1];
  });
  await A.locator('input[type=file][aria-label="Logo file"]').setInputFiles({ name: "northwind.png", mimeType: "image/png", buffer: Buffer.from(logoData, "base64") });
  await A.getByRole("button", { name: "Save workspace" }).click();
  await A.getByText("Workspace updated").first().waitFor({ timeout: 30_000 }).catch(() => {});
  const orgNow = await db.organization.findUniqueOrThrow({ where: { id: org }, select: { name: true, logoVersion: true, brandColor: true } });
  check("the admin renames the workspace, uploads a logo and picks a colour", orgNow.name === COMPANY && !!orgNow.logoVersion && orgNow.brandColor === "#0F766E", JSON.stringify(orgNow));

  const lockup = (p) => p.getByRole("link", { name: `${COMPANY} on IFlow, go to overview` });
  const logoLoaded = (p) => p.locator(`img[alt="${COMPANY} logo"]`).first().evaluate((img) => img.complete && img.naturalWidth > 0);
  await Promise.all([A.goto(`${BASE}/overview`, { waitUntil: "networkidle" }), K.goto(`${BASE}/overview`, { waitUntil: "networkidle" })]);
  check("the admin's sidebar shows the company and its logo, on IFlow", (await lockup(A).isVisible()) && (await logoLoaded(A)));
  check("the member's sidebar shows them too", (await lockup(K).isVisible()) && (await logoLoaded(K)));
  await pair("1-branding", A, K);

  // ── #general, side by side ──
  await Promise.all([A.goto(`${BASE}/chat`, { waitUntil: "networkidle" }), K.goto(`${BASE}/chat`, { waitUntil: "networkidle" })]);
  const general = await db.channel.findFirstOrThrow({ where: { organizationId: org, isDefault: true } });
  await Promise.all([A.goto(`${BASE}/chat/${general.id}`, { waitUntil: "networkidle" }), K.goto(`${BASE}/chat/${general.id}`, { waitUntil: "networkidle" })]);
  check("both open #general", (await A.getByRole("textbox", { name: "Message #general" }).isVisible()) && (await K.getByRole("textbox", { name: "Message #general" }).isVisible()));
  if (LIVE) {
    const up = await waitFor(() => live.has("A") && live.has("K"), 30_000);
    check("both windows connect to the realtime service", up >= 0, `${up} ms`);
    await A.waitForTimeout(500);
  }

  const text1 = `Morning team ${stamp}, ${devKey} is ready for review`;
  await send(A, "Message #general", text1);
  const t1 = await waitFor(() => K.getByText(text1).first().isVisible(), 10_000);
  const m1 = await db.message.findFirst({ where: { body: text1 } });
  check(`the member sees the admin's message arrive${LIVE ? " live" : ""}`, t1 >= 0 && (!LIVE || t1 < 3000), `${t1} ms`);
  check("the issue key shows a preview of the issue", m1 && (await K.locator(`#m-${m1.id}`).getByText(devTicket.title).first().isVisible().catch(() => false)));

  await hover(K, m1.id);
  await K.locator(`#m-${m1.id}`).getByRole("button", { name: "React with 👍" }).click();
  const t2 = await waitFor(() => A.locator(`#m-${m1.id}`).getByRole("button", { name: /^👍 1/ }).isVisible(), 10_000);
  check("the admin sees the member's 👍 reaction", t2 >= 0, `${t2} ms`);

  await hover(K, m1.id);
  await K.locator(`#m-${m1.id}`).getByRole("button", { name: "Reply in thread" }).click();
  const thread = K.getByRole("complementary", { name: "Thread" });
  const opened = await waitFor(() => thread.getByText(text1).first().isVisible(), 30_000);
  check("the thread opens beside the conversation with the message in it", opened >= 0, `${opened} ms`);
  const reply = `Looks good to me ${stamp}`;
  await send(K, "Reply in thread…", reply);
  const t3 = await waitFor(() => A.locator(`#m-${m1.id}`).getByRole("button", { name: /1 reply/ }).isVisible(), 10_000);
  check("the admin sees \"1 reply\" under the message", t3 >= 0, `${t3} ms`);
  const replyNote = await waitFor(() => db.notification.count({ where: { userId: admin.id, type: "CHAT_REPLY", createdAt: { gte: startedAt } } }), 5000);
  check("the admin is notified of the thread reply", replyNote >= 0);
  await pair("2-general-thread", A, K);
  await K.getByRole("button", { name: "Close thread" }).click();

  // @mention: typing "@adm" opens suggestions; Enter picks the person, then Enter sends.
  const box = K.getByRole("textbox", { name: "Message #general" });
  await box.click();
  await box.pressSequentially("@adm", { delay: 40 });
  await K.waitForTimeout(400);
  await box.press("Enter");
  await box.pressSequentially(`can you approve the copy? ${stamp}`, { delay: 5 });
  await box.press("Enter");
  const mentioned = await waitFor(() => db.notification.count({ where: { userId: admin.id, type: "CHAT_MENTION", createdAt: { gte: startedAt } } }), 8000);
  const mentionMsg = await db.message.findFirst({ where: { body: { contains: `can you approve the copy? ${stamp}` } } });
  check("an @mention picked from suggestions notifies the admin", mentioned >= 0 && !!mentionMsg?.body.startsWith(`@${admin.username}`), mentionMsg?.body ?? "no message");
  const t4 = await waitFor(() => A.getByText(`can you approve the copy? ${stamp}`).first().isVisible(), 10_000);
  check("the admin sees the mention", t4 >= 0, `${t4} ms`);

  // ── A direct message ──
  await K.getByRole("button", { name: "New message", exact: true }).click();
  const dlg = K.getByRole("dialog", { name: "New message" });
  await dlg.getByRole("textbox", { name: "People to message" }).fill(admin.displayName);
  await dlg.getByRole("button", { name: new RegExp(admin.displayName) }).first().click();
  await dlg.getByRole("button", { name: "Start conversation" }).click();
  await K.waitForURL((u) => /\/chat\/[a-z0-9]+$/i.test(u.pathname) && !u.pathname.endsWith(general.id), { timeout: 30_000 });
  const dmText = `Got a minute for the release notes? ${stamp}`;
  await send(K, `Message ${admin.displayName}`, dmText);
  const dm = await db.channel.findFirst({ where: { organizationId: org, dmKey } });
  check("the member opens a DM with the admin and writes", !!dm && (await waitFor(() => db.message.count({ where: { channelId: dm.id, body: dmText } }), 5000)) >= 0);
  if (LIVE) {
    const t5 = await waitFor(() => A.getByText(`New message from ${kamal.displayName}`).first().isVisible(), 6000);
    check("the admin gets a \"New message\" toast right away", t5 >= 0, `${t5} ms`);
  }
  const t6 = await waitFor(async () => (await A.getByRole("navigation", { name: "Conversations" }).getByRole("link", { name: new RegExp(kamal.displayName) }).count()) > 0, LIVE ? 6000 : 70_000);
  check("the DM appears in the admin's list, marked unread", t6 >= 0 && (await A.getByRole("navigation", { name: "Conversations" }).getByRole("link", { name: new RegExp(kamal.displayName) }).getByLabel("unread").count()) > 0, `${t6} ms`);
  await pair("3-direct-message", A, K);

  // ── A private channel stays invisible ──
  await A.getByRole("button", { name: "Add channels" }).click();
  await A.getByRole("menuitem", { name: "Create a channel" }).click();
  const privName = `qa-e2e-leadership-${stamp}`;
  await A.locator("#new-channel-name").fill(privName);
  await A.getByRole("radio", { name: /Private/ }).check();
  const wasAt = new URL(A.url()).pathname;
  await A.getByRole("button", { name: "Create channel" }).click();
  await waitFor(() => db.channel.findFirst({ where: { organizationId: org, name: privName } }), 10_000);
  const priv = await db.channel.findFirst({ where: { organizationId: org, name: privName } });
  await A.waitForURL((u) => priv && u.pathname === `/chat/${priv.id}` && u.pathname !== wasAt, { timeout: 30_000 }).catch(() => {});
  check("the admin creates a private channel and lands in it", priv?.kind === "PRIVATE" && new URL(A.url()).pathname === `/chat/${priv.id}`);
  await pair("4-private-channel", A, K);
  await K.goto(`${BASE}/chat/${priv.id}`, { waitUntil: "networkidle" });
  check("the member can't open it: it looks like it doesn't exist", (await K.getByText("This page doesn’t exist").isVisible()) && !(await K.getByText(privName).count()));
  await K.goto(`${BASE}/chat/${general.id}`, { waitUntil: "networkidle" });
  check("…and it isn't in the member's list", (await K.getByRole("navigation", { name: "Conversations" }).getByRole("link", { name: privName }).count()) === 0);

  // ── A message becomes an issue; the Dev channel hears about it ──
  await Promise.all([A.goto(`${BASE}/chat/${updates.id}`, { waitUntil: "networkidle" }), K.goto(`${BASE}/chat/${updates.id}`, { waitUntil: "networkidle" })]);
  await A.waitForTimeout(1200);
  const bugText = `Checkout button overlaps the total on small phones ${stamp}`;
  await send(A, `Message #${updates.name}`, bugText);
  await waitFor(() => db.message.count({ where: { body: bugText } }), 5000);
  const bugMsg = await db.message.findFirstOrThrow({ where: { body: bugText } });
  await A.locator(`#m-${bugMsg.id}`).waitFor({ timeout: 10_000 });
  await hover(A, bugMsg.id);
  await A.locator(`#m-${bugMsg.id}`).getByRole("button", { name: "More actions" }).click();
  await A.getByRole("menuitem", { name: "Create issue from message" }).click();
  const create = A.getByRole("dialog", { name: "Create issue" });
  await create.waitFor({ timeout: 30_000 });
  await pick(create.getByLabel("Board"), dev.name);
  check("Create issue opens with the message as its title", (await create.getByLabel("Title").inputValue()) === bugText);
  await create.getByRole("button", { name: "Create issue" }).click();
  const made = await waitFor(() => db.ticket.findFirst({ where: { title: bugText, boardId: dev.id } }), 15_000);
  const ticket = await db.ticket.findFirst({ where: { title: bugText } });
  check("the issue is created on the Dev board", made >= 0 && !!ticket);
  const linked = await waitFor(() => db.message.findFirst({ where: { parentId: bugMsg.id, kind: "ISSUE_EVENT", ticketId: ticket?.id } }), 8000);
  check("the message's thread records the new issue", linked >= 0);
  const key = ticket ? `${dev.key}-${ticket.number}` : "?";
  const t7 = await waitFor(() => K.getByRole("log").getByText(key).first().isVisible(), 12_000);
  check(`the member sees ${key} posted to the Dev channel`, t7 >= 0, `${t7} ms`);
  await pair("5-issue-from-message", A, K);
} catch (e) {
  check("the run finished without an error", false, e instanceof Error ? e.message.split("\n")[0] : String(e));
} finally {
  await browser.close();
  // Put the company back the way it was, and remove what this run made.
  await db.organization.update({ where: { id: org }, data: orgBefore });
  if (logoBefore) await db.organizationLogo.upsert({ where: { organizationId: org }, create: { organizationId: org, contentType: logoBefore.contentType, data: logoBefore.data }, update: { contentType: logoBefore.contentType, data: logoBefore.data } });
  else await db.organizationLogo.deleteMany({ where: { organizationId: org } });
  await db.ticket.deleteMany({ where: { title: { contains: stamp }, organizationId: org } });
  await db.channel.deleteMany({ where: { organizationId: org, name: { startsWith: "qa-e2e-" } } });
  if (!dmBefore) await db.channel.deleteMany({ where: { organizationId: org, dmKey } });
  await db.message.deleteMany({ where: { organizationId: org, body: { contains: stamp } } });
  await db.notification.deleteMany({ where: { organizationId: org, createdAt: { gte: startedAt }, OR: [{ type: { in: ["CHAT_MENTION", "CHAT_REPLY"] } }, { title: { contains: stamp } }] } });
  await db.$disconnect();

  if (SHOTS && shots.length) {
    // One picture per step: the admin's window on the left, the member's on the right.
    const b2 = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL ?? "msedge", headless: true });
    const page = await b2.newPage({ viewport: { width: 2600, height: 900 } });
    for (const s of shots) {
      await page.setContent(`<body style="margin:0;background:#1f2430;font:600 18px system-ui;color:#e6e8ee;display:flex;gap:40px;padding:20px">
        <figure style="margin:0"><figcaption style="margin-bottom:8px">Admin (Imaginum → ${COMPANY})</figcaption><img style="width:1260px;border-radius:10px" src="data:image/png;base64,${s.a}"></figure>
        <figure style="margin:0"><figcaption style="margin-bottom:8px">Member (kamal)</figcaption><img style="width:1260px;border-radius:10px" src="data:image/png;base64,${s.k}"></figure></body>`);
      await page.screenshot({ path: path.join(SHOTS, `chat-${s.name}.png`), fullPage: true });
    }
    await b2.close();
    console.log(`Side-by-side screenshots: ${fs.readdirSync(SHOTS).filter((f) => f.startsWith("chat-")).map((f) => path.join(SHOTS, f)).join(", ")}`);
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
