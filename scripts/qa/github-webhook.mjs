/**
 * QA check for the GitHub App integration without GitHub: signed webhook deliveries to
 * /api/github/webhook (pull request opened → linked, merged → issue moves to Done unless the
 * board turned that off, push with a Smart Commit run once, branches, a closed workspace,
 * uninstall), plus the install / setup redirects and the daily clean-up's secret.
 *
 * The app must run with a test app config: GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_APP_PRIVATE_KEY,
 * GITHUB_APP_WEBHOOK_SECRET, GITHUB_APP_CLIENT_ID, GITHUB_APP_CLIENT_SECRET and CRON_SECRET (any
 * values; nothing is sent to GitHub). Same env here, plus:
 *   DATABASE_URL=<local> QA_BASE_URL=http://localhost:3100 QA_PASSWORD=<seed password>
 *   PLAYWRIGHT_MODULE=<playwright-core/index.mjs> node scripts/qa/github-webhook.mjs
 * Everything it creates is removed afterwards. Exit 0 = all pass, 1 = a check failed, 2 = setup problem.
 */
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";

const host = (() => { try { return new URL(process.env.DATABASE_URL ?? "").hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) { console.error(`Refusing: DATABASE_URL host "${host}" is not local.`); process.exit(2); }
const BASE = process.env.QA_BASE_URL ?? "http://localhost:3100";
const SECRET = process.env.GITHUB_APP_WEBHOOK_SECRET;
const CRON = process.env.CRON_SECRET;
const PASSWORD = process.env.QA_PASSWORD;
const MOD = process.env.PLAYWRIGHT_MODULE;
if (!SECRET || !CRON || !PASSWORD || !MOD) { console.error("Set GITHUB_APP_WEBHOOK_SECRET, CRON_SECRET, QA_PASSWORD and PLAYWRIGHT_MODULE."); process.exit(2); }
const { chromium } = await import(pathToFileURL(MOD).href);

const db = new PrismaClient();
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };

const INSTALL = 900000000 + Math.floor(Math.random() * 99999999);
const repository = { full_name: "qa-co/app", html_url: "https://github.com/qa-co/app" };
const send = async (event, payload, { sign = true } = {}) => {
  const body = JSON.stringify({ installation: { id: INSTALL }, repository, sender: { login: "octo" }, ...payload });
  const sig = `sha256=${crypto.createHmac("sha256", sign ? SECRET : "wrong").update(body).digest("hex")}`;
  const res = await fetch(`${BASE}/api/github/webhook`, { method: "POST", body, headers: { "content-type": "application/json", "x-github-event": event, "x-hub-signature-256": sig } });
  return { status: res.status, json: await res.json().catch(() => ({})) };
};

const admin = await db.user.findUniqueOrThrow({ where: { username: "admin" } });
const org = admin.organizationId;
const original = { email: admin.email, emailVerifiedAt: admin.emailVerifiedAt, mustChangePassword: admin.mustChangePassword };
const stamp = Date.now().toString(36);
const email = `qa-gh-${stamp}@iflow.test`;
await db.user.update({ where: { id: admin.id }, data: { email, emailVerifiedAt: new Date(), mustChangePassword: false } });
const dev = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Dev Board" }, include: { columns: { orderBy: { order: "asc" } } } });
const moveBefore = dev.githubMoveOnMerge;
const todo = dev.columns.find((c) => c.category === "TODO") ?? dev.columns[0];
const mk = (title, order) => db.ticket.create({ data: { organizationId: org, boardId: dev.id, columnId: todo.id, title, department: dev.department, createdById: admin.id, order } });
const t1 = await mk(`QA-GH merge me ${stamp}`, 950);
const t2 = await mk(`QA-GH stay put ${stamp}`, 951);
const K1 = `${dev.key}-${t1.number}`;
const K2 = `${dev.key}-${t2.number}`;
const startedAt = new Date();
// The project's chat channel, where GitHub events are posted.
const channel = await db.channel.create({ data: { organizationId: org, kind: "PUBLIC", name: `qa-gh-${stamp}`, projectId: dev.projectId, createdById: admin.id } });
let installation = await db.githubInstallation.create({ data: { organizationId: org, installationId: String(INSTALL), accountLogin: "qa-co", accountType: "Organization", connectedById: admin.id } });

const pr = (number, title, extra = {}) => ({
  number,
  title,
  html_url: `https://github.com/qa-co/app/pull/${number}`,
  state: "open",
  draft: false,
  merged: false,
  head: { ref: `feature/${title.split(" ")[0].toLowerCase()}-work` },
  user: { login: "octo" },
  updated_at: new Date().toISOString(),
  ...extra,
});
const sha = () => crypto.randomBytes(20).toString("hex");

try {
  check("a bad signature is refused", (await send("ping", {}, { sign: false })).status === 401);
  check("ping answers", (await send("ping", {})).json.result === "pong");
  const stranger = await fetch(`${BASE}/api/github/webhook`, (() => {
    const body = JSON.stringify({ installation: { id: 1 }, action: "opened" });
    return { method: "POST", body, headers: { "x-github-event": "pull_request", "x-hub-signature-256": `sha256=${crypto.createHmac("sha256", SECRET).update(body).digest("hex")}` } };
  })());
  check("an installation no company connected is ignored", stranger.status === 202);

  // Pull request opened: linked to the issue, posted in the project's chat.
  const opened = await send("pull_request", { action: "opened", pull_request: pr(42, `${K1} add the thing`) });
  check("PR opened is stored", opened.json.result === "pr open", JSON.stringify(opened.json));
  const link = await db.githubItemIssue.findFirst({ where: { ticketId: t1.id, item: { kind: "PULL_REQUEST", ref: "42" } } });
  check("PR is linked to the issue it mentions", !!link);
  const branchLink = await db.githubItemIssue.findFirst({ where: { ticketId: t1.id, item: { kind: "BRANCH" } } });
  check("a PR alone doesn't invent a branch item", !branchLink);

  // Push with a Smart Commit from the admin's verified email.
  const commit = { id: sha(), message: `${K1} #comment Looks done to me\n\nmore text`, url: "https://github.com/qa-co/app/commit/x", timestamp: new Date().toISOString(), distinct: true, author: { email, name: "Admin", username: "octo" } };
  const pushed = await send("push", { ref: `refs/heads/feature/${K1.toLowerCase()}-work`, commits: [commit], head_commit: commit });
  check("push stores the commit and the branch", /push: 1 commits, 1 smart/.test(pushed.json.result ?? ""), JSON.stringify(pushed.json));
  const comment = await db.comment.findFirst({ where: { ticketId: t1.id, body: { contains: "Looks done to me" } } });
  check("#comment adds a comment as the matching IFlow user", comment?.authorId === admin.id);
  await send("push", { ref: `refs/heads/feature/${K1.toLowerCase()}-work`, commits: [commit], head_commit: commit });
  check("a redelivered push doesn't comment twice", (await db.comment.count({ where: { ticketId: t1.id, body: { contains: "Looks done to me" } } })) === 1);
  const stranger2 = { ...commit, id: sha(), message: `${K2} #done`, author: { email: "nobody@else.test", name: "Who" } };
  await send("push", { ref: "refs/heads/main", commits: [stranger2], head_commit: stranger2 });
  const t2now = await db.ticket.findUniqueOrThrow({ where: { id: t2.id }, include: { column: true } });
  check("Smart Commits from an email no one in IFlow has do nothing", t2now.column.category !== "DONE");
  check("…but the commit still shows on the issue", (await db.githubItemIssue.count({ where: { ticketId: t2.id, item: { kind: "COMMIT" } } })) === 1);

  // Merged: the issue moves to Done, by "GitHub".
  const merged = await send("pull_request", { action: "closed", pull_request: pr(42, `${K1} add the thing`, { state: "closed", merged: true, merged_at: new Date().toISOString() }) });
  check("PR merged is stored", merged.json.result === "pr merged", JSON.stringify(merged.json));
  const t1now = await db.ticket.findUniqueOrThrow({ where: { id: t1.id }, include: { column: true } });
  check("merging moves the issue to Done", t1now.column.category === "DONE" && !!t1now.completedAt, t1now.column.name);
  const log = await db.activityLog.findFirst({ where: { ticketId: t1.id, via: "github" }, orderBy: { createdAt: "desc" } });
  check("the move is in its history as GitHub", !!log && log.userId === null);
  const posts = await db.message.count({ where: { organizationId: org, authorId: null, kind: "ISSUE_EVENT", createdAt: { gte: startedAt }, channelId: channel.id, body: { contains: "pull request #42" } } });
  check("the project's chat heard about the PR", posts >= 2, String(posts));

  // The board's switch off: a merge leaves the issue where it is.
  await db.board.update({ where: { id: dev.id }, data: { githubMoveOnMerge: false } });
  await send("pull_request", { action: "opened", pull_request: pr(43, `${K2} keep me`) });
  await send("pull_request", { action: "closed", pull_request: pr(43, `${K2} keep me`, { state: "closed", merged: true, merged_at: new Date().toISOString() }) });
  const t2after = await db.ticket.findUniqueOrThrow({ where: { id: t2.id }, include: { column: true } });
  check("with the board's switch off, a merge doesn't move the issue", t2after.column.category !== "DONE");
  await db.board.update({ where: { id: dev.id }, data: { githubMoveOnMerge: moveBefore } });

  // Branches created and deleted.
  await send("create", { ref_type: "branch", ref: `${K2.toLowerCase()}-spike` });
  check("a new branch naming the issue is linked", (await db.githubItem.count({ where: { installationId: installation.id, kind: "BRANCH", ref: `${K2.toLowerCase()}-spike` } })) === 1);
  await send("delete", { ref_type: "branch", ref: `${K2.toLowerCase()}-spike` });
  check("a deleted branch goes away", (await db.githubItem.count({ where: { installationId: installation.id, kind: "BRANCH", ref: `${K2.toLowerCase()}-spike` } })) === 0);

  // A closed workspace takes no updates.
  const status = (await db.organization.findUniqueOrThrow({ where: { id: org } })).status;
  await db.organization.update({ where: { id: org }, data: { status: "SUSPENDED" } });
  const closed = await send("pull_request", { action: "opened", pull_request: pr(44, `${K2} while closed`) });
  await db.organization.update({ where: { id: org }, data: { status } });
  check("a suspended workspace takes no updates", closed.status === 202 && (await db.githubItem.count({ where: { installationId: installation.id, ref: "44" } })) === 0);

  // Install / setup redirects and the cron secret.
  const browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL ?? "msedge", headless: true });
  try {
    const ctx = await browser.newContext();
    const anon = await ctx.request.get(`${BASE}/api/github/install`, { maxRedirects: 0 });
    check("install needs a signed-in admin", anon.status() === 401);
    const page = await ctx.newPage();
    await page.goto(`${BASE}/login`, { waitUntil: "networkidle", timeout: 240_000 });
    await page.fill("#identifier", "admin");
    await page.fill("#password", PASSWORD);
    await page.click("button[type=submit]");
    await page.waitForURL((x) => !x.pathname.startsWith("/login"), { timeout: 120_000 });
    const go = await ctx.request.get(`${BASE}/api/github/install`, { maxRedirects: 0 });
    const loc = go.headers()["location"] ?? "";
    check("install sends the admin to GitHub with a signed state", go.status() >= 300 && go.status() < 400 && /^https:\/\/github\.com\/apps\/[a-z0-9-]+\/installations\/new\?state=/.test(loc), loc.slice(0, 80));
    const bad = await ctx.request.get(`${BASE}/api/github/setup?installation_id=${INSTALL}&code=abc&state=forged`, { maxRedirects: 0 });
    check("setup refuses a forged state", (bad.headers()["location"] ?? "").includes("github=expired"), bad.headers()["location"]);
    const state = new URL(loc).searchParams.get("state");
    const nocode = await ctx.request.get(`${BASE}/api/github/setup?installation_id=${INSTALL}&state=${encodeURIComponent(state)}`, { maxRedirects: 0 });
    check("setup refuses an install without GitHub's sign-in code", (nocode.headers()["location"] ?? "").includes("github=no-code"), nocode.headers()["location"]);
    await page.goto(`${BASE}/admin`, { waitUntil: "networkidle", timeout: 240_000 });
    check("Admin shows the connected account and Connect another", (await page.getByText("qa-co").count()) > 0 && (await page.getByRole("link", { name: "Connect another account" }).count()) === 1);
  } finally {
    await browser.close();
  }
  const cronNo = await fetch(`${BASE}/api/cron/purge-workspaces`);
  const cronYes = await fetch(`${BASE}/api/cron/purge-workspaces`, { headers: { authorization: `Bearer ${CRON}` } });
  const cronBody = await cronYes.json().catch(() => ({}));
  check("daily clean-up needs CRON_SECRET, and finds nothing due", cronNo.status === 401 && cronYes.status === 200 && cronBody.due === 0, JSON.stringify(cronBody));

  // Uninstalled on GitHub: the connection and everything it linked go away.
  const gone = await send("installation", { action: "deleted" });
  check("uninstall on GitHub removes the connection and its links", gone.json.result === "removed" && (await db.githubInstallation.count({ where: { id: installation.id } })) === 0 && (await db.githubItemIssue.count({ where: { ticketId: { in: [t1.id, t2.id] } } })) === 0);
  check("…and is in the audit log", !!(await db.auditLog.findFirst({ where: { organizationId: org, action: "github.uninstalled", targetId: installation.id } })));
  installation = null;
} catch (e) {
  fail++;
  console.error("ERROR", e);
} finally {
  if (installation) await db.githubInstallation.delete({ where: { id: installation.id } }).catch(() => undefined);
  await db.message.deleteMany({ where: { organizationId: org, authorId: null, kind: "ISSUE_EVENT", ticketId: { in: [t1.id, t2.id] } } });
  await db.channel.delete({ where: { id: channel.id } }).catch(() => undefined);
  await db.ticket.deleteMany({ where: { id: { in: [t1.id, t2.id] } } });
  await db.board.update({ where: { id: dev.id }, data: { githubMoveOnMerge: moveBefore } });
  await db.user.update({ where: { id: admin.id }, data: original });
  await db.$disconnect();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
