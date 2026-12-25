/**
 * The pictures in IFlow's docs (public/site/help/*.webp) and their sizes (src/lib/help/pictures.ts).
 *   node scripts/site-videos/pictures.mjs            all of them
 *   node scripts/site-videos/pictures.mjs board,chat  only these
 */
import fs from "node:fs";
import sharp from "sharp";
import { BASE, launch, person, sleep } from "./lib.mjs";

const DIR = "public/site/help/", LIST = "src/lib/help/pictures.ts", SIZE = { width: 1200, height: 780 };
const only = process.argv[2]?.split(",");
const shots = [];
/** `part`: what to cut out, as a locator with room around it, or a fixed box. Without it: the whole window. */
const shot = (name, who, path, prepare, part) => shots.push({ name, who, path, prepare, part });
const see = (text) => (p) => p.getByText(text).first().waitFor();
const around = (locator, room = 24) => async (p) => {
  const b = await locator(p).boundingBox(), x = Math.max(0, b.x - room), y = Math.max(0, b.y - room);
  return { x, y, width: Math.min(SIZE.width, b.x + b.width + room) - x, height: Math.min(SIZE.height, b.y + b.height + room) - y };
};
const dialog = (p) => p.getByRole("dialog").first();
const board = (name) => async (p) => p.locator('nav[aria-label="Main navigation"] a[href^="/board/"]', { hasText: name }).first().getAttribute("href");
const web = board("Engineering"), app = board("Mobile app");
const under = (which, tab) => async (p) => (await which(p)) + tab;

shot("overview", "dev", "/overview", async (p) => { await p.getByText("Next for you").first().waitFor(); await p.locator("#overview-hello").evaluate((h) => { const t = [...h.childNodes].find((n) => n.nodeType === 3); if (t) t.data = t.data.replace(/^[^,]+/, "Good morning"); }); });
shot("search", "dev", "/overview", async (p) => { await p.keyboard.press("Control+k"); await p.keyboard.type("checkout"); await p.getByText("Checkout test plan").waitFor(); await sleep(400); }, around(dialog, 40));
shot("help-menu", "dev", web, async (p) => { await p.getByRole("button", { name: /^Help/ }).click(); await p.getByRole("menuitem", { name: "IFlow docs" }).waitFor(); }, { x: 640, y: 0, width: 560, height: 330 });
shot("windows-button", "dev", web, async (p) => { await p.getByRole("button", { name: "Get IFlow for Windows" }).click(); await p.getByText("How to install it").waitFor(); }, { x: 640, y: 0, width: 560, height: 330 });
shot("board", "dev", web, async (p) => { await p.getByRole("button", { name: /Group by/ }).click(); await p.getByRole("menuitemradio", { name: "Assignee" }).click(); await sleep(700); });
shot("create-issue", "dev", web, async (p) => { await p.getByRole("button", { name: "Create", exact: true }).first().click(); await dialog(p).waitFor(); await dialog(p).getByLabel("Title").fill("Show delivery date before payment"); }, around(dialog));
shot("issue", "rahul", web, async (p) => { await p.locator('[aria-label*="Checkout: payment step"]').first().click(); await dialog(p).getByText("New error states are in the design file.").waitFor(); });
shot("summary", "dev", under(web, "/summary"), see("Status overview"));
shot("timeline", "dev", under(web, "/timeline"), see("New checkout"));
shot("list", "dev", under(web, "/list"), see("Fix Safari date picker"));
shot("backlog", "dev", under(app, "/backlog"), see("Sprint 5"));
shot("burndown", "dev", under(app, "/reports"), see("Velocity"));
shot("releases", "dev", under(web, "/releases"), see("Spring launch"));
shot("my-tasks", "rahul", "/my-tasks", see("Fix Safari date picker"));
shot("import", "dev", "/import", async (p) => {
  const csv = "Issue key,Issue Type,Summary,Status,Priority,Assignee,Labels,Due Date\nSHOP-1,Story,Gift wrapping,To Do,Medium,Rahul Sharma,shop,\nSHOP-2,Bug,Wrong tax on refunds,In Progress,High,Meera Joshi,shop,\nSHOP-3,Task,New product photos,Selected for Development,Low,Anika Kapoor,shop,\nSHOP-4,Story,Store finder,Done,Medium,Dev Varma,shop,\n";
  await p.locator('input[type="file"]').first().setInputFiles({ name: "jira.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await p.getByText("Selected for Development").first().waitFor();
});
shot("chat", "dev", "/chat", async (p) => { await p.getByRole("link", { name: /website-relaunch/ }).first().click(); await p.getByText("I’ll run the test cases").waitFor(); });
shot("documents", "dev", "/docs", see("Brand guidelines"));
shot("doc-page", "dev", "/docs", async (p) => { await p.locator('#main-content a[href^="/docs/"]', { hasText: "How we release" }).last().click(); await p.locator(".ProseMirror").getByText("Release checklist").waitFor(); });
shot("page-tracker", "dev", "/page-tracker", see("Account settings"));
shot("teams", "dev", "/teams", async (p) => { await p.locator('#main-content a[href^="/teams/"]', { hasText: "Storefront" }).first().click(); await p.getByText("Open issues").first().waitFor(); });
shot("expenses", "dev", "/expenses", see("Test phones"));
shot("people", "sana", "/people", see("Meera Joshi"));
shot("person", "sana", "/admin", async (p) => { await p.locator('#main-content a[href^="/admin/people/"]', { hasText: "Anika Kapoor" }).first().click(); await p.getByText("Save tools").waitFor(); });
shot("tools", "sana", "/admin/tools", see("What each role has"));
shot("branding", "sana", "/admin", async (p) => { const f = p.getByRole("button", { name: "Save workspace" }); await f.scrollIntoViewIfNeeded(); });
shot("audit", "sana", "/admin/audit", see("Download CSV"));
shot("environments", "sana", "/environments", see("Staging"));

const b = await launch(), todo = shots.filter((s) => !only || only.includes(s.name)), bad = [];
fs.mkdirSync(DIR, { recursive: true });
// One sign-in per person, then two windows at a time.
const people = {};
for (const who of new Set(todo.map((s) => s.who))) people[who] = (await person(b, who, SIZE, false)).context();
async function take({ name, who, path, prepare, part }) {
  const p = await people[who].newPage();
  try {
    p.setDefaultTimeout(15000);
    let to = path;
    if (typeof path === "function") { await p.goto(BASE + "/overview", { waitUntil: "domcontentloaded" }); await p.locator('nav[aria-label="Main navigation"] a[href^="/board/"]').first().waitFor(); to = await path(p); }
    if (to !== "/overview" || typeof path !== "function") await p.goto(BASE + to, { waitUntil: "load" });
    await p.addStyleTag({ content: "nextjs-portal,.nprogress,#nprogress{display:none!important}" });
    await sleep(900);
    await prepare(p);
    await sleep(900);
    const clip = typeof part === "function" ? await part(p) : part;
    // Taken at twice the size, kept at one and a half: sharp on every screen, and light to load.
    const png = await p.screenshot({ clip });
    const { width, height } = await sharp(png).resize(Math.round((await sharp(png).metadata()).width * 0.75)).webp({ quality: 76, effort: 6, smartSubsample: true }).toFile(`${DIR}${name}.webp`);
    console.log(name, width, height);
  } catch (e) {
    bad.push(name);
    await p.screenshot({ path: `${process.env.TOOLS_DIR ?? "."}/failed-${name}.png` }).catch(() => {});
    console.log("FAILED", name, String(e.message).split("\n")[0]);
  } finally {
    await p.close();
  }
}
const line = [...todo];
await Promise.all([0, 1].map(async () => { while (line.length) await take(line.shift()); }));
await b.close();

const sizes = [];
for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith(".webp")).sort()) { const m = await sharp(DIR + f).metadata(); sizes.push(`  "${f.slice(0, -5)}": [${m.width}, ${m.height}],`); }
fs.writeFileSync(LIST, `/** Width and height of every picture in public/site/help. Written by scripts/site-videos/pictures.mjs. */\nexport const PICTURES: Record<string, [width: number, height: number]> = {\n${sizes.join("\n")}\n};\n`);
if (bad.length) { console.error("Not taken:", bad.join(", ")); process.exit(1); }
