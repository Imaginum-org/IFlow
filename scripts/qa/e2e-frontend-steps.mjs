/**
 * QA browser checks for the frontend revamp (steps 2-6), in a real headless browser:
 *   A  login form: every input has a label[for], empty submit sets aria-invalid + describedby
 *   B  ticket Sheet: focus moves in and is trapped; Escape over a confirm closes ONLY the
 *      confirm; Escape again closes the sheet and focus returns to the card
 *   C  ?ticket= deep link: URL follows the open ticket, a reload reopens it, Copy link
 *      writes the right URL to the clipboard and that URL opens the ticket
 *   D  Dracula theme: `dark:` variants apply, toasts are dark (and light on the light theme)
 *   E  wiki: a failed save shows "Not saved" + Retry; Retry saves to the database
 *
 * Same prerequisites as e2e-board-dnd.mjs (running dev server, SEEDED disposable DB,
 * playwright-core outside the repo):
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> QA_BASE_URL=http://localhost:3100 \
 *   QA_PASSWORD=<seed temp password> PLAYWRIGHT_MODULE=<scratch>/pw/node_modules/playwright-core/index.mjs \
 *   [QA_BROWSER_CHANNEL=msedge|chrome] [QA_SHOTS=<dir for screenshots>] node scripts/qa/e2e-frontend-steps.mjs
 */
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
const T = { timeout: 120_000 };

const admin = await db.user.findUniqueOrThrow({ where: { username: "admin" } });
await db.user.update({ where: { id: admin.id }, data: { mustChangePassword: false, isActive: true } });
const board = await db.board.findFirstOrThrow({ where: { organizationId: admin.organizationId, name: "Dev Board" } });
const ticket = await db.ticket.findFirstOrThrow({ where: { boardId: board.id }, orderBy: { createdAt: "asc" } });
const project = await db.project.findFirstOrThrow({ where: { organizationId: admin.organizationId } });
const notebook = await db.notebook.create({ data: { organizationId: admin.organizationId, title: "QA wiki save", projectId: project.id, createdById: admin.id, content: "<p>start</p>" } });

const browser = await chromium.launch({ channel: process.env.QA_BROWSER_CHANNEL ?? "msedge", headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
const page = await ctx.newPage();
const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
async function step(name, fn) {
  try { await fn(); } catch (e) { check(`${name} (threw)`, false, String(e?.message ?? e).split("\n")[0]); await shot(`fail-${name}`); }
}

try {
  // ── A: login form ──
  await step("A", async () => {
    await page.goto(`${BASE}/login`, { waitUntil: "networkidle", ...T });
    const labels = await page.evaluate(() =>
      [...document.querySelectorAll("form input:not([type=hidden])")].map((i) => ({ id: i.id, label: !!(i.id && document.querySelector(`label[for="${CSS.escape(i.id)}"]`)) })),
    );
    check("A login: every input has a label[for]", labels.length >= 2 && labels.every((l) => l.label), JSON.stringify(labels));
    await page.click("button[type=submit]");
    await page.waitForTimeout(500);
    const inv = await page.evaluate(() => ["identifier", "password"].map((id) => {
      const el = document.getElementById(id);
      const desc = (el?.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean).map((d) => document.getElementById(d)?.textContent?.trim()).join(" | ");
      return { id, invalid: el?.getAttribute("aria-invalid"), desc };
    }));
    check("A login: empty submit sets aria-invalid=true on both fields", inv.every((x) => x.invalid === "true"), JSON.stringify(inv));
    check("A login: error text is linked with aria-describedby", inv.every((x) => x.desc.length > 0), JSON.stringify(inv.map((x) => x.desc)));
    await page.fill("#identifier", "admin");
    await page.fill("#password", PASSWORD);
    const inv2 = await page.evaluate(() => document.getElementById("identifier")?.getAttribute("aria-invalid"));
    check("A login: aria-invalid clears once the field is valid", inv2 !== "true", `aria-invalid=${inv2}`);
    await page.click("button[type=submit]");
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), T);
  });

  // ── B: ticket sheet ──
  const sheet = page.getByRole("dialog", { name: `Issue: ${ticket.title}` });
  // Card label changed with the keyboard sensors ("<title>. Press Enter to open, Space to move."); accept both.
  const cardSel = (t) => `[aria-label="Open ticket: ${t.replace(/"/g, '\\"')}"], [aria-label^="${t.replace(/"/g, '\\"')}. "]`;
  const card = page.locator(cardSel(ticket.title)).first();
  await step("B", async () => {
    await page.goto(`${BASE}/board/${board.id}`, { waitUntil: "networkidle", ...T });
    await card.focus();
    await page.keyboard.press("Enter");
    await sheet.waitFor({ state: "visible", timeout: 15_000 });
    await page.waitForTimeout(300);
    check("B sheet: opens from the card with the keyboard", await sheet.isVisible());
    check("B sheet: focus moves into the sheet", await sheet.evaluate((el) => el.contains(document.activeElement)));
    let escaped = 0;
    for (let i = 0; i < 60; i++) { await page.keyboard.press("Tab"); if (!(await sheet.evaluate((el) => el.contains(document.activeElement)))) escaped++; }
    for (let i = 0; i < 20; i++) { await page.keyboard.press("Shift+Tab"); if (!(await sheet.evaluate((el) => el.contains(document.activeElement)))) escaped++; }
    check("B sheet: Tab/Shift+Tab stay inside (80 presses)", escaped === 0, `${escaped} escapes`);
    check("B sheet: page scroll locked", (await page.evaluate(() => document.body.style.overflow)) === "hidden");

    await sheet.getByRole("button", { name: "Delete issue" }).click();
    const confirm = page.getByRole("dialog", { name: "Delete this issue?" });
    await confirm.waitFor({ state: "visible", timeout: 10_000 });
    await page.waitForTimeout(200);
    check("B confirm: focus is in the confirm", await confirm.evaluate((el) => el.contains(document.activeElement)));
    let leaks = 0;
    for (let i = 0; i < 8; i++) { await page.keyboard.press("Tab"); if (!(await confirm.evaluate((el) => el.contains(document.activeElement)))) leaks++; }
    check("B confirm: focus trapped in the top overlay, not the sheet", leaks === 0, `${leaks} leaks`);
    await shot("B-confirm-over-sheet");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    const confirmGone = !(await confirm.isVisible().catch(() => false));
    const sheetStays = await sheet.isVisible();
    check("B Escape #1 closes only the confirm", confirmGone && sheetStays, `confirmGone=${confirmGone} sheetVisible=${sheetStays}`);
    check("B Escape on confirm did not delete the ticket", !!(await db.ticket.findUnique({ where: { id: ticket.id } })));
    check("B focus returns into the sheet after the confirm closes", await sheet.evaluate((el) => el.contains(document.activeElement)));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    check("B Escape #2 closes the sheet", !(await sheet.isVisible().catch(() => false)));
    const focusLabel = await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName);
    check("B focus returns to the card that opened the sheet", !!focusLabel && (focusLabel === `Open ticket: ${ticket.title}` || focusLabel.startsWith(`${ticket.title}. `)), `focused: ${focusLabel}`);
    check("B ?ticket= removed from the URL on close", !new URL(page.url()).searchParams.get("ticket"), page.url());
    check("B scroll lock released", (await page.evaluate(() => document.body.style.overflow)) !== "hidden");
  });

  // ── C: deep link + copy link ──
  await step("C", async () => {
    await card.click();
    await sheet.waitFor({ state: "visible", timeout: 15_000 });
    await page.waitForTimeout(500);
    check("C URL carries ?ticket=<id> while open", new URL(page.url()).searchParams.get("ticket") === ticket.id, page.url());
    await page.reload({ waitUntil: "networkidle", ...T });
    await sheet.waitFor({ state: "visible", timeout: 30_000 }).catch(() => {});
    check("C reload reopens the same ticket", await sheet.isVisible());
    await page.evaluate(() => navigator.clipboard.writeText("")).catch(() => {});
    await sheet.getByRole("button", { name: "Copy link to this issue" }).click();
    await page.waitForTimeout(500);
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    const expected = `${BASE}/board/${board.id}?ticket=${ticket.id}`;
    check("C Copy link writes the ticket URL", clip === expected, `clipboard=${clip}`);
    check("C Copy link shows a toast", await page.getByText("Link copied").first().isVisible().catch(() => false));
    const p2 = await ctx.newPage();
    await p2.goto(clip || expected, { waitUntil: "networkidle", ...T });
    const s2 = p2.getByRole("dialog", { name: `Issue: ${ticket.title}` });
    await s2.waitFor({ state: "visible", timeout: 30_000 }).catch(() => {});
    check("C copied link opens the ticket in a new tab", await s2.isVisible());
    await p2.close();
    await page.keyboard.press("Escape");
  });

  // ── D: Dracula theme ──
  async function themeProbe(theme) {
    await page.evaluate((t) => localStorage.setItem("theme", t), theme);
    await page.reload({ waitUntil: "networkidle", ...T });
    await page.waitForTimeout(500);
    return page.evaluate(() => {
      const el = document.createElement("span");
      el.className = "text-red-600 dark:text-red-400"; // pair used by the login form / wiki status
      document.body.appendChild(el);
      const color = getComputedStyle(el).color;
      el.remove();
      return { cls: document.documentElement.className, color, bg: getComputedStyle(document.body).backgroundColor };
    });
  }
  async function toastTheme() {
    await page.locator(cardSel(ticket.title)).first().click();
    await sheet.waitFor({ state: "visible", timeout: 15_000 });
    await sheet.getByRole("button", { name: "Copy link to this issue" }).click();
    await page.getByText("Link copied").first().waitFor({ timeout: 5_000 });
    const t = await page.evaluate(() => {
      const ol = document.querySelector("[data-sonner-toaster]");
      const toast = document.querySelector("[data-sonner-toast]");
      return { attr: ol?.getAttribute("data-sonner-theme") ?? ol?.getAttribute("data-theme"), bg: toast ? getComputedStyle(toast).backgroundColor : null };
    });
    await page.keyboard.press("Escape");
    return t;
  }
  await step("D", async () => {
    await page.goto(`${BASE}/board/${board.id}`, { waitUntil: "networkidle", ...T });
    const light = await themeProbe("light");
    const lightToast = await toastTheme();
    const drac = await themeProbe("dracula");
    await shot("D-dracula-board");
    const dracToast = await toastTheme();
    await shot("D-dracula-toast");
    check("D dracula class on <html>", /\bdracula\b/.test(drac.cls), drac.cls);
    check("D dark: variant applies under Dracula (red-400 not red-600)", drac.color === "rgb(248, 113, 113)" && light.color === "rgb(220, 38, 38)", `light=${light.color} dracula=${drac.color}`);
    check("D toasts are dark under Dracula", dracToast.attr === "dark", JSON.stringify(dracToast));
    check("D toasts are light under the light theme", lightToast.attr === "light", JSON.stringify(lightToast));
    await page.evaluate(() => localStorage.setItem("theme", "dark"));
  });

  // ── E: wiki save failure + retry ──
  await step("E", async () => {
    await page.goto(`${BASE}/wiki/${notebook.id}`, { waitUntil: "networkidle", ...T });
    const editor = page.locator(".ProseMirror").first();
    await editor.waitFor({ state: "visible", timeout: 60_000 });
    let aborted = 0;
    const blockSaves = async (route) => {
      const r = route.request();
      if (r.method() === "POST" && r.headers()["next-action"]) { aborted++; return route.abort("failed"); }
      return route.continue();
    };
    await page.route(`**/wiki/${notebook.id}*`, blockSaves);
    await editor.click();
    await page.keyboard.press("End");
    await page.keyboard.type(" QA-unsaved-edit");
    const status = page.getByRole("status").filter({ hasText: /saved|Saving|Not saved|Unsaved|Live|Offline|Connect/i }).last();
    await page.getByText("Not saved").first().waitFor({ timeout: 15_000 }).catch(() => {});
    await shot("E-wiki-not-saved");
    const notSaved = await page.getByText("Not saved").first().isVisible().catch(() => false);
    const retry = page.getByRole("button", { name: "Retry" });
    check("E failed save shows 'Not saved'", notSaved, `aborted requests=${aborted}; status="${(await status.textContent().catch(() => ""))?.trim()}"`);
    check("E failed save offers Retry", await retry.isVisible().catch(() => false));
    const before = (await db.notebook.findUniqueOrThrow({ where: { id: notebook.id } })).content;
    check("E nothing reached the DB while blocked", !before.includes("QA-unsaved-edit"));
    await page.unroute(`**/wiki/${notebook.id}*`, blockSaves);
    await retry.click();
    await page.getByText("Not saved").first().waitFor({ state: "hidden", timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const after = (await db.notebook.findUniqueOrThrow({ where: { id: notebook.id } })).content;
    check("E Retry saves the edit to the DB", after.includes("QA-unsaved-edit"), after.slice(0, 120));
    check("E 'Not saved' gone after Retry", !(await page.getByText("Not saved").first().isVisible().catch(() => false)), `status="${(await status.textContent().catch(() => ""))?.trim()}"`);
  });
} finally {
  await browser.close();
  await db.notebook.deleteMany({ where: { id: notebook.id } });
  await db.$disconnect();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
