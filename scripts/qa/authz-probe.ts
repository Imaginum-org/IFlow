/**
 * QA live authorization probe. Drives a RUNNING dev server over HTTP (real
 * sessions, real server actions) against a DISPOSABLE, SEEDED database, and
 * prints PASS/FAIL per check.
 *
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db>  (local only; refused otherwise)
 *   QA_BASE_URL=http://localhost:3100   NEXT_DIST_DIR=.next-check   (the dev server's distDir)
 *   QA_PASSWORD=<seed temp password>    (prisma/seed.ts TEMP_PASSWORD)
 *   npx tsx scripts/qa/authz-probe.ts
 *
 * Setup it performs on the scratch DB (idempotent): clears mustChangePassword for
 * the seed users, makes "aditya" a MANAGER, removes kamal/aditya from Design
 * Board, assigns one Design ticket to kamal, creates two environments and two
 * notebooks. Checks QA-14 (mentions/assignment need board access), QA-13 (no inactive
 * assignees), QA-02 (staff accounts can't be changed by a company admin; staff still can).
 * Restores what it changes. Never point it at a real database.
 */
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const DB = process.env.DATABASE_URL ?? "";
const host = (() => { try { return new URL(DB).hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
  console.error(`Refusing to run: DATABASE_URL host "${host}" is not local. This probe mutates data.`);
  process.exit(2);
}
const BASE = process.env.QA_BASE_URL ?? "http://localhost:3100";
const DIST = process.env.NEXT_DIST_DIR ?? ".next";
const PASSWORD = process.env.QA_PASSWORD;
if (!PASSWORD) { console.error("Set QA_PASSWORD (the seed's temporary password)."); process.exit(2); }

const db = new PrismaClient();
let pass = 0, fail = 0;
const results: string[] = [];
function check(name: string, ok: boolean, detail = "") {
  ok ? pass++ : fail++;
  const line = `${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`;
  results.push(line);
  console.log(line);
}

// ── HTTP helpers ────────────────────────────────────────────────────────────
type Jar = Map<string, string>;
const cookieHeader = (j: Jar) => [...j].map(([k, v]) => `${k}=${v}`).join("; ");
function store(j: Jar, res: Response) {
  for (const c of res.headers.getSetCookie()) { const [kv] = c.split(";"); const i = kv.indexOf("="); j.set(kv.slice(0, i), kv.slice(i + 1)); }
}
async function get(j: Jar | null, p: string) {
  const res = await fetch(BASE + p, { headers: j ? { cookie: cookieHeader(j) } : {}, redirect: "manual" });
  return { status: res.status, body: await res.text(), location: res.headers.get("location") };
}
async function login(identifier: string): Promise<Jar> {
  const j: Jar = new Map();
  const r1 = await fetch(BASE + "/api/auth/csrf"); store(j, r1);
  const { csrfToken } = (await r1.json()) as { csrfToken: string };
  const r2 = await fetch(BASE + "/api/auth/callback/credentials", {
    method: "POST", redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookieHeader(j) },
    body: new URLSearchParams({ csrfToken, identifier, password: PASSWORD! }),
  });
  store(j, r2);
  if (![...j.keys()].some((k) => k.includes("session-token"))) throw new Error(`login failed for ${identifier}`);
  return j;
}
function actionIds(): Record<string, string> {
  const file = path.join(DIST, "server", "server-reference-manifest.json");
  const m = JSON.parse(fs.readFileSync(file, "utf8")) as { node: Record<string, { workers: Record<string, { moduleId: string }> }> };
  const out: Record<string, string> = {};
  for (const v of Object.values(m.node)) for (const w of Object.values(v.workers)) {
    const q = decodeURIComponent(w.moduleId.split("actions=")[1] ?? "").split("&__client_imported__")[0];
    if (!q) continue;
    for (const [, acts] of JSON.parse(q) as [string, { id: string; exportedName: string }[]][]) for (const a of acts) out[a.exportedName] = a.id;
  }
  return out;
}
let IDS: Record<string, string> = {};
type ActionOut = { ok: boolean; threw: boolean; value: any; raw: string };
async function act(j: Jar, name: string, ...args: unknown[]): Promise<ActionOut> {
  const id = IDS[name];
  if (!id) throw new Error(`action ${name} not in manifest (open a page that imports it first)`);
  const res = await fetch(BASE + "/overview", {
    method: "POST",
    headers: { "Next-Action": id, Origin: BASE, "Content-Type": "text/plain;charset=UTF-8", Accept: "text/x-component", cookie: cookieHeader(j) },
    body: JSON.stringify(args),
  });
  const raw = await res.text();
  const line = raw.split("\n").find((l) => l.startsWith("1:"));
  if (!line || line.startsWith("1:E")) return { ok: false, threw: true, value: null, raw: raw.slice(0, 200) };
  let value: any = null;
  try { value = JSON.parse(line.slice(2)); } catch { return { ok: false, threw: true, value: null, raw: line.slice(0, 200) }; }
  const ok = value == null ? true : value.success === true || value.ok === true || (value.success === undefined && value.ok === undefined && !value.error);
  return { ok, threw: false, value, raw: line.slice(0, 200) };
}
async function actForm(j: Jar, name: string, fields: Record<string, string | Blob>): Promise<ActionOut> {
  const id = IDS[name];
  if (!id) throw new Error(`action ${name} not in manifest`);
  const form = new FormData();
  // Same order as React: the fields first, then the root ("0") that points at them.
  for (const [k, v] of Object.entries(fields)) form.set(`1_${k}`, v);
  form.set("0", JSON.stringify(["$K1"]));
  const res = await fetch(BASE + "/overview", { method: "POST", headers: { "Next-Action": id, Origin: BASE, Accept: "text/x-component", cookie: cookieHeader(j) }, body: form });
  const raw = await res.text();
  const line = raw.split("\n").find((l) => l.startsWith("1:"));
  if (!line || line.startsWith("1:E")) return { ok: false, threw: true, value: null, raw: raw.slice(0, 200) };
  let value: any = null;
  try { value = JSON.parse(line.slice(2)); } catch { return { ok: false, threw: true, value: null, raw: line.slice(0, 200) }; }
  return { ok: value?.success === true, threw: false, value, raw: line.slice(0, 200) };
}
async function getJson(j: Jar | null, p: string) {
  const r = await get(j, p);
  let json: any = null;
  try { json = JSON.parse(r.body); } catch {}
  return { ...r, json };
}
const denied = (r: ActionOut) => !r.ok;
const show = (r: ActionOut) => (r.threw ? "threw" : JSON.stringify(r.value?.error ?? r.value)?.slice(0, 80));
const isNotFoundPage = (r: { status: number; body: string }) => r.status === 404 || r.body.includes("NEXT_HTTP_ERROR_FALLBACK;404");

// ── main ────────────────────────────────────────────────────────────────────
async function main() {
  const u = async (username: string) => db.user.findUniqueOrThrow({ where: { username } });
  const [admin, kamal, aditya, sarthak, acme] = await Promise.all(["admin", "kamal", "aditya", "sarthak", "acme.dev"].map(u));
  // Precondition: these are tenant fixtures. A run of another tool that flags "admin" as IFlow staff
  // (isPlatformAdmin) and was interrupted makes the QA-02 checks fail for the wrong reason.
  const staffFixtures = [admin, kamal, aditya, sarthak, acme].filter((x) => x.isPlatformAdmin).map((x) => x.username);
  if (staffFixtures.length) {
    console.error(`Setup problem: ${staffFixtures.join(", ")} flagged as IFlow staff (isPlatformAdmin), probably left over from an interrupted run. Clear the flag in the scratch DB and re-run.`);
    await db.$disconnect();
    process.exit(2);
  }
  const org = admin.organizationId;
  const design = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Design Board" }, include: { columns: true } });
  const dev = await db.board.findFirstOrThrow({ where: { organizationId: org, name: "Dev Board" }, include: { columns: true } });
  const [t1, t2] = await db.ticket.findMany({ where: { boardId: design.id }, orderBy: { createdAt: "asc" }, take: 2 });
  const label = await db.label.findFirstOrThrow({ where: { organizationId: org } });

  // setup
  await db.user.updateMany({ where: { username: { in: ["admin", "kamal", "aditya", "sarthak", "acme.dev"] } }, data: { mustChangePassword: false, isActive: true } });
  await db.user.update({ where: { id: aditya.id }, data: { role: "MANAGER" } });
  for (const x of [kamal, aditya]) {
    await db.user.update({ where: { id: x.id }, data: { accessibleBoards: { disconnect: { id: design.id }, connect: { id: dev.id } } } });
  }
  await db.ticketAssignee.deleteMany({ where: { ticketId: t2.id } });
  await db.ticket.update({ where: { id: t2.id }, data: { assigneeId: null } });
  await db.ticket.update({ where: { id: t1.id }, data: { assigneeId: kamal.id } });
  const project = await db.project.findFirstOrThrow({ where: { organizationId: org } });
  const envA = await db.environment.create({ data: { organizationId: org, name: "QA env A (kamal writes)", projectId: project.id, createdById: admin.id, writeUsers: { connect: { id: kamal.id } } } });
  const envB = await db.environment.create({ data: { organizationId: org, name: "QA env B (no kamal)", projectId: project.id, createdById: admin.id } });
  const varB = await db.environmentVariable.create({ data: { organizationId: org, environmentId: envB.id, key: "QA_SECRET", value: "plain-legacy" } });
  const nb1 = await db.notebook.create({ data: { organizationId: org, title: "QA notebook 1", projectId: project.id, createdById: admin.id, content: "<p>x</p>" } });
  const nb2 = await db.notebook.create({ data: { organizationId: org, title: "QA notebook 2", projectId: project.id, createdById: admin.id, content: "<p>x</p>" } });

  const jAdmin = await login("admin"), jKamal = await login("kamal"), jAditya = await login("aditya"), jAcme = await login("acme.dev");
  // compile the pages that import the actions so their ids are in the manifest
  for (const p of [`/board/${dev.id}`, "/my-tasks", "/environments", `/environments/${envA.id}`, "/wiki", "/people", "/admin", "/meetings", "/overview", "/chat", `/board/${dev.id}/list`, `/board/${dev.id}/backlog`, "/issues"]) await get(jAdmin, p);
  IDS = actionIds();

  // ── BE-01 / QA-01 board access ──
  for (const [who, j] of [["MEMBER kamal", jKamal], ["MANAGER aditya", jAditya]] as const) {
    check(`${who}: /board/<Design> is not-found`, isNotFoundPage(await get(j, `/board/${design.id}`)));
    const prof = await get(j, "/profile");
    // A bare board link (no ?ticket=) is the sidebar/palette entry; ticket deep links in the
    // person's own activity feed are allowed (e.g. a ticket they're assigned to).
    const boardLink = new RegExp(`/board/${design.id}(?!\\?ticket=)["\\\\]`);
    check(`${who}: Design Board absent from sidebar/palette`, prof.status === 200 && !boardLink.test(prof.body), `status ${prof.status}`);
    check(`${who}: GET /api/tickets/<unassigned Design ticket> = 404`, (await get(j, `/api/tickets/${t2.id}`)).status === 404);
    const col = design.columns[0].id;
    const probes: [string, unknown[]][] = [
      ["createTicket", [{ boardId: design.id, columnId: col, title: "QA-PROBE should be refused" }]],
      ["updateTicket", [{ ticketId: t2.id, changes: { title: "QA-PROBE renamed" } }]],
      ["moveTicket", [{ ticketId: t2.id, toColumnId: design.columns[1].id, toOrder: 0 }]],
      ["addLabel", [{ ticketId: t2.id, labelId: label.id }]],
      ["removeLabel", [{ ticketId: t2.id, labelId: label.id }]],
      ["addComment", [{ ticketId: t2.id, body: "QA-PROBE comment" }]],
      ["getBoardFingerprint", [design.id]],
      ["deleteTicket", [{ ticketId: t2.id }]],
      ["assignTicket", [{ ticketId: t2.id, assigneeId: j === jKamal ? kamal.id : aditya.id }]],
      ["setTicketAssignees", [{ ticketId: t2.id, assigneeIds: [j === jKamal ? kamal.id : aditya.id] }]],
    ];
    for (const [name, args] of probes) { const r = await act(j, name, ...args); check(`${who}: ${name} on Design is refused`, denied(r), show(r)); }
  }
  const mUpd = await act(jAditya, "updateColumn", { columnId: design.columns[0].id, name: design.columns[0].name, category: design.columns[0].category, wipLimit: null });
  check("MANAGER aditya: updateColumn on Design is refused", denied(mUpd), show(mUpd));
  // assignee exception + positive paths
  check("MEMBER kamal: assigned Design ticket readable via API", (await get(jKamal, `/api/tickets/${t1.id}`)).status === 200);
  const cAssigned = await act(jKamal, "addComment", { ticketId: t1.id, body: "QA-PROBE assignee comment" });
  check("MEMBER kamal: can comment on own assigned Design ticket", cAssigned.ok, show(cAssigned));
  const own = await act(jKamal, "createTicket", { boardId: dev.id, columnId: dev.columns[0].id, title: "QA-PROBE allowed on Dev" });
  check("MEMBER kamal: createTicket on Dev (has access) works", own.ok, show(own));
  const adminBoard = await get(jAdmin, `/board/${design.id}`);
  check("ADMIN: /board/<Design> renders tickets", !isNotFoundPage(adminBoard) && adminBoard.body.includes(t2.title));
  check("ADMIN: GET /api/tickets/<Design ticket> = 200", (await get(jAdmin, `/api/tickets/${t2.id}`)).status === 200);
  check("CROSS-TENANT acme.dev: GET /api/tickets/<Imaginum ticket> = 404", (await get(jAcme, `/api/tickets/${t1.id}`)).status === 404);
  const xt = await act(jAcme, "updateTicket", { ticketId: t1.id, changes: { title: "QA-PROBE pwned" } });
  check("CROSS-TENANT acme.dev: updateTicket on Imaginum ticket refused", denied(xt), show(xt));

  // ── step 2: environments ──
  // Mutations return { success:false, error } (BE: env actions no longer throw); `readable`
  // = the browser gets the message itself, not a 500 with a digest.
  const readable = (r: ActionOut) => !r.threw && r.value?.success === false && typeof r.value?.error === "string" && r.value.error.length > 0;
  const idor = await act(jKamal, "deleteEnvVar", { id: varB.id, environmentId: envA.id });
  const still = await db.environmentVariable.findUnique({ where: { id: varB.id } });
  check("ENV: delete var of env B via write access to env A is refused (QA-04)", denied(idor) && !!still, `${show(idor)}; var ${still ? "kept" : "DELETED"}`);
  check("ENV: that refusal is a readable {success:false} error, not a thrown 500", readable(idor), show(idor));
  const inj = await act(jKamal, "deleteEnvVar", { id: { not: "" }, environmentId: envA.id });
  check("ENV: object-injected id rejected with a readable error", denied(inj) && readable(inj), show(inj));
  const noVar = await act(jKamal, "deleteEnvVar", { id: "cqaprobemissing000000000", environmentId: envA.id });
  check("ENV: deleting a missing variable gives a readable error", readable(noVar), show(noVar));
  const noWrite = await act(jKamal, "saveEnvVar", { environmentId: envB.id, key: "QA_X", value: "y" });
  check("ENV: saveEnvVar without access is refused with a readable error", readable(noWrite) && !(await db.environmentVariable.findFirst({ where: { environmentId: envB.id, key: "QA_X" } })), show(noWrite));
  const badKey = await act(jAdmin, "saveEnvVar", { environmentId: envA.id, key: "bad key=1", value: "y" });
  check("ENV: invalid key gives the validation message", readable(badKey) && /letters, digits/.test(badKey.value.error), show(badKey));
  const xtEnv = await act(jAcme, "deleteEnv", { id: envB.id });
  check("CROSS-TENANT acme.dev: deleteEnv on Imaginum env refused, env kept", denied(xtEnv) && !!(await db.environment.findUnique({ where: { id: envB.id } })), show(xtEnv));
  const read = await act(jKamal, "getEnvironmentVariables", envB.id);
  check("ENV: no-access user cannot read env B", denied(read), show(read));

  // ── step 3: wiki ──
  const dk = await act(jKamal, "deleteNotebook", nb1.id);
  check("WIKI: MEMBER cannot delete someone else's notebook", denied(dk) && !!(await db.notebook.findUnique({ where: { id: nb1.id } })), show(dk));
  const dm = await act(jAditya, "deleteNotebook", nb2.id);
  check("WIKI: MANAGER can delete a notebook", dm.ok && !(await db.notebook.findUnique({ where: { id: nb2.id } })), show(dm));
  const bad = await act(jKamal, "updateNotebookContent", "not-a-cuid", "<p>x</p>");
  check("WIKI: non-cuid id rejected with a generic error", denied(bad) && !/prisma|invalid `/i.test(bad.raw), show(bad));

  // ── QA-14 mentions / assignment of people without board access ──
  // kamal has no Design access (setup); sarthak has (seed). t2 is an unassigned Design ticket.
  const anurag = await u("anurag");
  const mention = await act(jAdmin, "addComment", { ticketId: t2.id, body: "QA-PROBE ping @kamal and @sarthak" });
  const mentionCommentId = mention.value?.data?.id as string | undefined;
  const notes = mentionCommentId ? await db.notification.findMany({ where: { commentId: mentionCommentId }, select: { userId: true } }) : [];
  check("QA-14: mention posts the comment", mention.ok && !!mentionCommentId, show(mention));
  check("QA-14: no notification for a mentioned user without board access", !notes.some((n) => n.userId === kamal.id), `recipients=${JSON.stringify(notes.map((n) => n.userId))}`);
  check("QA-14 (control): mentioned user WITH board access is notified", notes.some((n) => n.userId === sarthak.id));
  const asgNoAccess = await act(jAdmin, "assignTicket", { ticketId: t2.id, assigneeId: kamal.id });
  check("QA-14: assignTicket to a user without board access is refused", denied(asgNoAccess) && !(await db.ticket.findUniqueOrThrow({ where: { id: t2.id } })).assigneeId, show(asgNoAccess));
  const setNoAccess = await act(jAdmin, "setTicketAssignees", { ticketId: t2.id, assigneeIds: [kamal.id] });
  check("QA-14: setTicketAssignees with a user without board access is refused", denied(setNoAccess) && (await db.ticketAssignee.count({ where: { ticketId: t2.id } })) === 0, show(setNoAccess));

  // ── QA-13 inactive assignees ──
  const devTicket = await db.ticket.findFirstOrThrow({ where: { boardId: dev.id }, orderBy: { createdAt: "asc" } });
  const devBefore = await db.ticket.findUniqueOrThrow({ where: { id: devTicket.id }, select: { assigneeId: true } });
  const devAssigneesBefore = await db.ticketAssignee.findMany({ where: { ticketId: devTicket.id }, select: { userId: true } });
  await db.user.update({ where: { id: anurag.id }, data: { isActive: false, accessibleBoards: { connect: { id: dev.id } } } });
  try {
    const a1 = await act(jAdmin, "assignTicket", { ticketId: devTicket.id, assigneeId: anurag.id });
    const a2 = await act(jAdmin, "setTicketAssignees", { ticketId: devTicket.id, assigneeIds: [anurag.id] });
    const cur = await db.ticket.findUniqueOrThrow({ where: { id: devTicket.id }, select: { assigneeId: true } });
    const curExtra = await db.ticketAssignee.findMany({ where: { ticketId: devTicket.id, userId: anurag.id } });
    check("QA-13: assignTicket to an inactive user is refused", denied(a1) && cur.assigneeId !== anurag.id, show(a1));
    check("QA-13: setTicketAssignees with an inactive user is refused", denied(a2) && curExtra.length === 0, show(a2));
    const m2 = await act(jAdmin, "addComment", { ticketId: devTicket.id, body: "QA-PROBE ping @anurag" });
    const n2 = m2.value?.data?.id ? await db.notification.count({ where: { commentId: m2.value.data.id, userId: anurag.id } }) : -1;
    check("QA-13: mentioning an inactive user creates no notification", m2.ok && n2 === 0, `count=${n2}`);
  } finally {
    await db.user.update({ where: { id: anurag.id }, data: { isActive: true } });
  }
  const a3 = await act(jAdmin, "assignTicket", { ticketId: devTicket.id, assigneeId: anurag.id });
  check("QA-13 (control): assigning the same user once active works", a3.ok, show(a3));
  await db.ticketAssignee.deleteMany({ where: { ticketId: devTicket.id } });
  if (devAssigneesBefore.length) await db.ticketAssignee.createMany({ data: devAssigneesBefore.map((x) => ({ ticketId: devTicket.id, userId: x.userId })) });
  await db.ticket.update({ where: { id: devTicket.id }, data: { assigneeId: devBefore.assigneeId } });

  // ── Work flow step 0: Admins can be given work; assignment notifies; quick-add into Done completes ──
  {
    const since = new Date();
    const newNotes = (userId: string) =>
      db.notification.count({ where: { userId, ticketId: devTicket.id, type: "TICKET_ASSIGNED", createdAt: { gte: since } } });
    const toAdmin = await act(jAditya, "assignTicket", { ticketId: devTicket.id, assigneeId: admin.id });
    const afterAdmin = await db.ticket.findUniqueOrThrow({ where: { id: devTicket.id }, select: { assigneeId: true } });
    check("STEP0: a MANAGER can assign an Admin (Admins open every board)", toAdmin.ok && afterAdmin.assigneeId === admin.id, show(toAdmin));
    check("STEP0: the assigned Admin gets a TICKET_ASSIGNED notification", (await newNotes(admin.id)) === 1);
    const many = await act(jAdmin, "setTicketAssignees", { ticketId: devTicket.id, assigneeIds: [admin.id, kamal.id] });
    check("STEP0: setTicketAssignees with the Admin and kamal works", many.ok, show(many));
    check("STEP0: kamal (newly added) is notified once", (await newNotes(kamal.id)) === 1);
    check("STEP0: the Admin isn't notified of their own change (still 1)", (await newNotes(admin.id)) === 1);
    const again = await act(jAdmin, "setTicketAssignees", { ticketId: devTicket.id, assigneeIds: [admin.id, kamal.id] });
    check("STEP0: re-saving the same assignees notifies no one again", again.ok && (await newNotes(kamal.id)) === 1, show(again));
    await db.ticketAssignee.deleteMany({ where: { ticketId: devTicket.id } });
    if (devAssigneesBefore.length) await db.ticketAssignee.createMany({ data: devAssigneesBefore.map((x) => ({ ticketId: devTicket.id, userId: x.userId })) });
    await db.ticket.update({ where: { id: devTicket.id }, data: { assigneeId: devBefore.assigneeId } });
    await db.notification.deleteMany({ where: { ticketId: devTicket.id, type: "TICKET_ASSIGNED", createdAt: { gte: since } } });

    const doneCol = dev.columns.find((c) => c.category === "DONE");
    if (doneCol) {
      const qd = await act(jKamal, "createTicket", { boardId: dev.id, columnId: doneCol.id, title: "QA-PROBE added straight to Done" });
      const made = qd.value?.data?.id ? await db.ticket.findUnique({ where: { id: qd.value.data.id }, select: { completedAt: true } }) : null;
      check("STEP0: quick-add into a Done column sets completedAt", qd.ok && !!made?.completedAt, show(qd));
      if (qd.value?.data?.id) await db.ticket.delete({ where: { id: qd.value.data.id } });
    } else {
      check("STEP0: Dev Board has a Done-category column (fixture)", false);
    }
  }

  // ── Work flow W1: issue keys and /browse, the wider Create, board and column settings ──
  {
    const keyOf = async (id: string) => {
      const t = await db.ticket.findUniqueOrThrow({ where: { id }, select: { number: true, board: { select: { key: true } } } });
      return `${t.board.key}-${t.number}`;
    };
    const [k1, k2] = await Promise.all([keyOf(t1.id), keyOf(t2.id)]);
    const redirectsTo = (r: { status: number; body: string; location: string | null }, path: string) =>
      (r.location ?? "").includes(path) || r.body.includes(`NEXT_REDIRECT;replace;${path}`) || r.body.includes(`NEXT_REDIRECT;push;${path}`);

    check(`W1: kamal /browse/${k2} (Design, not assigned) is not-found`, isNotFoundPage(await get(jKamal, `/browse/${k2}`)));
    check(`W1: kamal /browse/${k1.toLowerCase()} (assigned) opens it in My Tasks`, redirectsTo(await get(jKamal, `/browse/${k1.toLowerCase()}`), `/my-tasks?ticket=${t1.id}`));
    check(`W1: admin /browse/${k2} opens it on its board`, redirectsTo(await get(jAdmin, `/browse/${k2}`), `/board/${design.id}?ticket=${t2.id}`));
    check("W1: /browse of a key that doesn't exist is not-found", isNotFoundPage(await get(jAdmin, "/browse/ZZZ-999999")));
    check("W1: /browse of garbage is not-found", isNotFoundPage(await get(jAdmin, "/browse/not-a-key")));
    check(`W1: acme.dev /browse/${k1} (another company) is not-found`, isNotFoundPage(await get(jAcme, `/browse/${k1}`)));

    const s2 = await act(jKamal, "searchEverything", { q: k2 });
    check(`W1: kamal searching ${k2} finds nothing`, s2.ok && (s2.value?.data?.tickets ?? []).length === 0, show(s2));
    const s1 = await act(jKamal, "searchEverything", { q: k1 });
    check(`W1: kamal searching ${k1} finds it first`, s1.ok && s1.value?.data?.tickets?.[0]?.id === t1.id, show(s1));

    const opt = await act(jKamal, "getCreateIssueOptions", { boardId: design.id });
    check("W1: kamal can't load Create options for Design", denied(opt), show(opt));
    const tt = await act(jKamal, "setTicketType", { ticketId: t2.id, type: "BUG" });
    check("W1: kamal can't change the type of a Design issue", denied(tt), show(tt));

    // Assignees must be able to open the board: sarthak loses Dev access for this check.
    const sarthakDev = await db.board.count({ where: { id: dev.id, members: { some: { id: sarthak.id } } } });
    await db.user.update({ where: { id: sarthak.id }, data: { accessibleBoards: { disconnect: { id: dev.id } } } });
    try {
      const cNo = await act(jKamal, "createTicket", { boardId: dev.id, title: "QA-PROBE assignee without access", assigneeIds: [sarthak.id] });
      check("W1: createTicket with an assignee who can't open the board is refused", denied(cNo), show(cNo));
    } finally {
      if (sarthakDev) await db.user.update({ where: { id: sarthak.id }, data: { accessibleBoards: { connect: { id: dev.id } } } });
    }
    const cX = await act(jKamal, "createTicket", { boardId: dev.id, title: "QA-PROBE assignee from another company", assigneeIds: [acme.id] });
    check("W1: createTicket with an assignee from another company is refused", denied(cX), show(cX));
    const acmeLabel = await db.label.findFirst({ where: { organizationId: acme.organizationId } });
    if (acmeLabel) {
      const cL = await act(jKamal, "createTicket", { boardId: dev.id, title: "QA-PROBE label from another company", labelIds: [acmeLabel.id] });
      check("W1: createTicket with another company's label is refused", denied(cL), show(cL));
    }
    const sub = await act(jKamal, "createTicket", { boardId: dev.id, title: "QA-PROBE sub-task without parent", type: "SUBTASK" });
    check("W1: createTicket as a Sub-task (needs a parent, W2) is refused", denied(sub), show(sub));
    const full = await act(jKamal, "createTicket", {
      boardId: dev.id, title: "QA-PROBE full create", type: "BUG", priority: "HIGH", description: "steps", assigneeIds: [kamal.id, admin.id], labelIds: [label.id], dueDate: new Date(Date.now() + 86400000).toISOString(),
    });
    const fullRow = full.value?.data?.id
      ? await db.ticket.findUnique({ where: { id: full.value.data.id }, include: { labels: true, extraAssignees: true, board: { select: { key: true } } } })
      : null;
    check(
      "W1: createTicket with type, priority, assignees, label and due date saves them all",
      full.ok && fullRow?.type === "BUG" && fullRow.priority === "HIGH" && fullRow.assigneeId === kamal.id && fullRow.extraAssignees.length === 2 && fullRow.labels.length === 1 && !!fullRow.dueDate,
      show(full),
    );
    check("W1: the new issue gets the next number and its key back", !!fullRow && full.value?.data?.key === `${fullRow.board.key}-${fullRow.number}`, show(full));
    check("W1: the assigned Admin is notified (kamal, the creator, isn't)",
      !!fullRow && (await db.notification.count({ where: { ticketId: fullRow.id, userId: admin.id, type: "TICKET_ASSIGNED" } })) === 1 &&
      (await db.notification.count({ where: { ticketId: fullRow.id, userId: kamal.id } })) === 0);
    const noCol = dev.columns.slice().sort((a, b) => a.order - b.order).find((c) => c.category === "TODO");
    check("W1: without a column the issue lands in the first To-do column", !!fullRow && fullRow.columnId === noCol?.id);

    // Board setup: Members never; Managers only on boards they can open; Admins anywhere.
    const devCol = dev.columns[0];
    const memberTries: [string, unknown[]][] = [
      ["updateBoard", [{ boardId: dev.id, name: dev.name, key: "QAMEM" }]],
      ["createColumn", [{ boardId: dev.id, name: "QA-PROBE column" }]],
      ["reorderColumn", [{ columnId: devCol.id, toOrder: 1 }]],
      ["deleteColumn", [{ columnId: devCol.id, moveToColumnId: dev.columns[1].id }]],
      ["updateColumn", [{ columnId: devCol.id, name: "QA renamed", category: devCol.category, wipLimit: null }]],
    ];
    for (const [name, args] of memberTries) { const r = await act(jKamal, name, ...args); check(`W1: MEMBER kamal: ${name} on Dev is refused`, denied(r), show(r)); }
    for (const [name, args] of [
      ["updateBoard", [{ boardId: design.id, name: design.name, key: "QAMGR" }]],
      ["createColumn", [{ boardId: design.id, name: "QA-PROBE column" }]],
      ["deleteColumn", [{ columnId: design.columns[0].id, moveToColumnId: design.columns[1].id }]],
      ["reorderColumn", [{ columnId: design.columns[0].id, toOrder: 1 }]],
    ] as [string, unknown[]][]) {
      const r = await act(jAditya, name, ...args);
      check(`W1: MANAGER aditya: ${name} on Design (no access) is refused`, denied(r) && !/only admins/i.test(r.value?.error ?? ""), show(r));
    }
    const devBoardBefore = await db.board.findUniqueOrThrow({ where: { id: dev.id }, select: { name: true, key: true, previousKeys: true } });
    const designKey = (await db.board.findUniqueOrThrow({ where: { id: design.id }, select: { key: true } })).key;
    const clash = await act(jAditya, "updateBoard", { boardId: dev.id, name: dev.name, key: designKey });
    check("W1: a key another board uses is refused", denied(clash), show(clash));
    const added = await act(jAditya, "createColumn", { boardId: dev.id, name: "QA-PROBE column", category: "IN_REVIEW" });
    check("W1: MANAGER aditya can add a column to Dev", added.ok && added.value?.data?.category === "IN_REVIEW", show(added));
    if (added.value?.data?.id) {
      const del = await act(jAditya, "deleteColumn", { columnId: added.value.data.id });
      check("W1: MANAGER aditya can delete an empty column", del.ok && !(await db.column.findUnique({ where: { id: added.value.data.id } })), show(del));
    }
    const doneCols = dev.columns.filter((c) => c.category === "DONE");
    if (doneCols.length === 1) {
      const lastDone = await act(jAdmin, "deleteColumn", { columnId: doneCols[0].id, moveToColumnId: devCol.id });
      check("W1: the board's only Done column can't be deleted", denied(lastDone) && !!(await db.column.findUnique({ where: { id: doneCols[0].id } })), show(lastDone));
    }
    const holding = await act(jAdmin, "deleteColumn", { columnId: noCol!.id });
    check("W1: deleting a column with issues needs a column to move them to", denied(holding) && !!(await db.column.findUnique({ where: { id: noCol!.id } })), show(holding));

    const renamed = await act(jAditya, "updateBoard", { boardId: dev.id, name: dev.name, key: "QAWEB" });
    const rk = await db.board.findUniqueOrThrow({ where: { id: dev.id }, select: { key: true, previousKeys: true } });
    check("W1: MANAGER aditya can change Dev's key; the old key is kept", renamed.ok && rk.key === "QAWEB" && rk.previousKeys.includes(devBoardBefore.key), show(renamed));
    if (fullRow) {
      const oldLink = await get(jKamal, `/browse/${devBoardBefore.key}-${fullRow.number}`);
      check("W1: the old key still opens the issue", redirectsTo(oldLink, `/board/${dev.id}?ticket=${fullRow.id}`));
      const newLink = await get(jKamal, `/browse/QAWEB-${fullRow.number}`);
      check("W1: the new key opens it too", redirectsTo(newLink, `/board/${dev.id}?ticket=${fullRow.id}`));
    }
    const back = await act(jAdmin, "updateBoard", { boardId: dev.id, name: devBoardBefore.name, key: devBoardBefore.key });
    check("W1: changing back to an old key works", back.ok, show(back));
    await db.board.update({ where: { id: dev.id }, data: { key: devBoardBefore.key, previousKeys: devBoardBefore.previousKeys } });

    const proj = await act(jAditya, "updateProject", { projectId: project.id, name: "QA renamed project" });
    check("W1: MANAGER can't rename a project", denied(proj), show(proj));

    await db.notification.deleteMany({ where: { ticket: { title: { startsWith: "QA-PROBE" } } } });
  }

  // ── Work flow W2: parents, links, watchers, watcher notifications ──
  // kamal (MEMBER) opens Dev, not Design; t1 (Design) is assigned to kamal, t2 (Design) is hidden from kamal.
  {
    const P = "QA-PROBE W2";
    const keyOf = async (id: string) => {
      const t = await db.ticket.findUniqueOrThrow({ where: { id }, select: { number: true, board: { select: { key: true } } } });
      return `${t.board.key}-${t.number}`;
    };
    const mk = async (j: Jar, input: Record<string, unknown>) => act(j, "createTicket", { boardId: dev.id, ...input });
    const epic = await mk(jKamal, { title: `${P} epic`, type: "EPIC" });
    const task = await mk(jKamal, { title: `${P} task`, type: "TASK" });
    const E = epic.value?.data?.id as string, T = task.value?.data?.id as string;
    check("W2: kamal creates an epic and a task on Dev", epic.ok && task.ok && !!E && !!T, show(epic) + " " + show(task));
    const watchT = await db.ticketWatcher.count({ where: { ticketId: T, userId: kamal.id } });
    check("W2: the creator watches the new issue", watchT === 1);

    const sub = await mk(jKamal, { title: `${P} sub-task`, type: "SUBTASK", parentId: T });
    const subRow = sub.value?.data?.id ? await db.ticket.findUnique({ where: { id: sub.value.data.id } }) : null;
    check("W2: a sub-task under a task is created with its parent", sub.ok && subRow?.parentId === T && subRow?.type === "SUBTASK", show(sub));
    const subUnderEpic = await mk(jKamal, { title: `${P} sub under epic`, type: "SUBTASK", parentId: E });
    check("W2: a sub-task can't sit directly under an epic", denied(subUnderEpic), show(subUnderEpic));
    const crossParent = await mk(jKamal, { title: `${P} cross-board parent`, type: "TASK", parentId: t2.id });
    check("W2: a parent on another (hidden) board is refused", denied(crossParent), show(crossParent));
    const inEpic = await mk(jKamal, { title: `${P} task in epic`, type: "STORY", parentId: E });
    check("W2: a story can be created in an epic", inEpic.ok, show(inEpic));

    const setP = await act(jKamal, "setTicketParent", { ticketId: T, parentId: E });
    check("W2: kamal puts the task in the epic", setP.ok && (await db.ticket.findUniqueOrThrow({ where: { id: T } })).parentId === E, show(setP));
    const setPOther = await act(jKamal, "setTicketParent", { ticketId: T, parentId: t1.id });
    check("W2: a parent on another board is refused (even one kamal can see)", denied(setPOther), show(setPOther));
    const setPNoBoard = await act(jKamal, "setTicketParent", { ticketId: t1.id, parentId: null });
    check("W2: an assignee without board access can't change the parent", denied(setPNoBoard), show(setPNoBoard));
    const toEpic = await act(jKamal, "setTicketType", { ticketId: T, type: "EPIC" });
    check("W2: a task in an epic can't become an epic", denied(toEpic), show(toEpic));
    const epicToTask = await act(jKamal, "setTicketType", { ticketId: E, type: "TASK" });
    check("W2: an epic with issues in it can't become a task", denied(epicToTask), show(epicToTask));

    const cand = await act(jKamal, "findParentCandidates", { ticketId: T });
    check("W2: parent search offers epics on the same board only", cand.ok && (cand.value?.data ?? []).some((c: any) => c.id === E) && (cand.value?.data ?? []).every((c: any) => c.type === "EPIC"), show(cand));
    const candHidden = await act(jKamal, "findParentCandidates", { ticketId: t2.id });
    check("W2: parent search on a hidden issue is refused", denied(candHidden), show(candHidden));

    const [k1, k2] = await Promise.all([keyOf(t1.id), keyOf(t2.id)]);
    const linkHidden = await act(jKamal, "addTicketLink", { ticketId: T, kind: "BLOCKS", otherKey: k2 });
    check(`W2: kamal can't link to ${k2} (hidden)`, denied(linkHidden) && /can open/i.test(linkHidden.value?.error ?? ""), show(linkHidden));
    const linkFromHidden = await act(jKamal, "addTicketLink", { ticketId: t2.id, kind: "RELATES", otherKey: await keyOf(T) });
    check("W2: kamal can't link from a hidden issue", denied(linkFromHidden), show(linkFromHidden));
    const linkOk = await act(jKamal, "addTicketLink", { ticketId: T, kind: "RELATES", otherKey: k1.toLowerCase() });
    check(`W2: kamal can link to ${k1} (assigned to them, other board)`, linkOk.ok, show(linkOk));
    const dupe = await act(jKamal, "addTicketLink", { ticketId: T, kind: "RELATES", otherKey: k1 });
    check("W2: the same link twice is refused", denied(dupe), show(dupe));
    const adminLink = await act(jAdmin, "addTicketLink", { ticketId: T, kind: "BLOCKED_BY", otherKey: k2 });
    check("W2: admin links the task to a Design issue", adminLink.ok, show(adminLink));
    const otherPair = await db.ticketLink.create({ data: { organizationId: org, type: "RELATES", fromId: t1.id < t2.id ? t1.id : t2.id, toId: t1.id < t2.id ? t2.id : t1.id } });

    const apiRes = await get(jKamal, `/api/tickets/${T}`);
    const api = apiRes.status === 200 ? JSON.parse(apiRes.body) : null;
    const hiddenLink = api?.links?.find((l: any) => l.kind === "BLOCKED_BY");
    const shownLink = api?.links?.find((l: any) => l.kind === "RELATES");
    check(`W2: the panel shows ${k2} to kamal as restricted, key only`, !!hiddenLink && hiddenLink.issue.restricted === true && hiddenLink.issue.key === k2 && !apiRes.body.includes(t2.title));
    check(`W2: the panel shows ${k1} to kamal in full`, !!shownLink && shownLink.issue.restricted === false && shownLink.issue.title === t1.title);
    check("W2: the panel shows the parent and the sub-task", api?.parent?.id === E && api?.children?.some((c: any) => c.id === subRow?.id) && api?.childProgress?.total === 1);
    const epicApi = await get(jKamal, `/api/tickets/${E}`);
    check("W2: the epic lists its issues with progress", epicApi.status === 200 && JSON.parse(epicApi.body).childProgress?.total === 2);

    const rmForeign = await act(jKamal, "removeTicketLink", { ticketId: T, linkId: otherPair.id });
    check("W2: removing a link that isn't on this issue is refused", denied(rmForeign) && !!(await db.ticketLink.findUnique({ where: { id: otherPair.id } })), show(rmForeign));
    const rmHiddenSide = await act(jKamal, "removeTicketLink", { ticketId: t2.id, linkId: otherPair.id });
    check("W2: removing a link from a hidden issue is refused", denied(rmHiddenSide), show(rmHiddenSide));
    const rmOwn = await act(jKamal, "removeTicketLink", { ticketId: T, linkId: hiddenLink?.linkId ?? "x" });
    check("W2: kamal can remove a link from their issue, even to a restricted one", rmOwn.ok, show(rmOwn));
    await db.ticketLink.delete({ where: { id: otherPair.id } });

    // (Other sections may have assigned kamal to t2 before, which leaves a watcher row: compare before/after.)
    await db.ticketWatcher.deleteMany({ where: { ticketId: t2.id, userId: kamal.id } });
    const watchHidden = await act(jKamal, "setWatching", { ticketId: t2.id, watching: true });
    check("W2: kamal can't watch a hidden issue", denied(watchHidden) && (await db.ticketWatcher.count({ where: { ticketId: t2.id, userId: kamal.id } })) === 0, show(watchHidden));
    const unwatch = await act(jKamal, "setWatching", { ticketId: T, watching: false });
    const rewatch = await act(jKamal, "setWatching", { ticketId: T, watching: true });
    check("W2: kamal can stop and start watching their issue", unwatch.ok && rewatch.ok && (await db.ticketWatcher.count({ where: { ticketId: T, userId: kamal.id } })) === 1);

    // Watcher notifications: kamal watches T; aditya watches T but loses Dev access.
    await db.ticketWatcher.create({ data: { organizationId: org, ticketId: T, userId: aditya.id } });
    await db.user.update({ where: { id: aditya.id }, data: { accessibleBoards: { disconnect: { id: dev.id } } } });
    await db.notification.deleteMany({ where: { ticketId: T } });
    try {
      const com = await act(jAdmin, "addComment", { ticketId: T, body: "QA-PROBE W2 comment from admin" });
      const forKamal = await db.notification.findMany({ where: { userId: kamal.id, ticketId: T, type: "TICKET_UPDATED" } });
      check("W2: a comment notifies the watchers", com.ok && forKamal.length === 1 && /commented on/.test(forKamal[0]?.title ?? "") && (forKamal[0]?.link ?? "").startsWith("/browse/"), show(com));
      check("W2: a watcher who lost access to the board isn't notified", (await db.notification.count({ where: { userId: aditya.id, ticketId: T } })) === 0);
      check("W2: the commenter now watches the issue", (await db.ticketWatcher.count({ where: { ticketId: T, userId: admin.id } })) === 1);
      const todo = dev.columns.find((c) => c.category === "TODO") ?? dev.columns[0];
      const currentCol = (await db.ticket.findUniqueOrThrow({ where: { id: T } })).columnId;
      const other = dev.columns.find((c) => c.id !== currentCol)!;
      const mv = await act(jAdmin, "moveTicket", { ticketId: T, toColumnId: other.id, toOrder: 0 });
      const after = await db.notification.findMany({ where: { userId: kamal.id, ticketId: T, type: "TICKET_UPDATED" } });
      check("W2: a move soon after updates the same unread note (no pile-up)", mv.ok && after.length === 1 && /moved/.test(after[0]?.title ?? ""), show(mv));
      await act(jAdmin, "moveTicket", { ticketId: T, toColumnId: todo.id, toOrder: 0 });
      const own = await act(jKamal, "updateTicket", { ticketId: T, changes: { priority: "URGENT" } });
      const adminNote = await db.notification.findMany({ where: { userId: admin.id, ticketId: T, type: "TICKET_UPDATED" } });
      const kamalNote = await db.notification.findMany({ where: { userId: kamal.id, ticketId: T, type: "TICKET_UPDATED" } });
      check("W2: a priority change notifies other watchers, not the person who made it", own.ok && adminNote.length === 1 && /Urgent/.test(adminNote[0]?.title ?? "") && kamalNote.every((n) => !/Urgent/.test(n.title)), show(own));
    } finally {
      await db.user.update({ where: { id: aditya.id }, data: { accessibleBoards: { connect: { id: dev.id } } } });
    }

    // Deleting: sub-tasks go with their parent; issues in a deleted epic stay, without the epic.
    const delT = await act(jKamal, "deleteTicket", { ticketId: T });
    check("W2: deleting an issue deletes its sub-tasks", delT.ok && !(await db.ticket.findUnique({ where: { id: subRow?.id ?? "x" } })), show(delT));
    const delE = await act(jKamal, "deleteTicket", { ticketId: E });
    const story = inEpic.value?.data?.id ? await db.ticket.findUnique({ where: { id: inEpic.value.data.id } }) : null;
    check("W2: deleting an epic keeps its issues, without the epic", delE.ok && !!story && story.parentId === null, show(delE));

    await db.notification.deleteMany({ where: { ticket: { title: { startsWith: P } } } });
    await db.ticket.deleteMany({ where: { title: { startsWith: P } } });
  }

  // ── Version 2.0 chat: private channels, DMs, threads, reactions, search, issue previews, branding ──
  // admin (ADMIN), aditya (MANAGER), kamal (MEMBER; can't open Design's t2), acme.dev (another company).
  {
    const P = `qa-probe-${Date.now().toString(36)}`;
    const word = `zebra${Date.now().toString(36)}`;
    const general = await act(jKamal, "browseChannels");
    const generalId = (general.value?.data as { id: string; name: string }[] | undefined)?.find((c) => c.name === "general")?.id;
    // Opening /chat makes #general for a company that doesn't have one yet.
    if (!generalId) await get(jKamal, "/chat");
    const gen = generalId ?? (await db.channel.findFirstOrThrow({ where: { organizationId: org, isDefault: true } })).id;

    const priv = await act(jAdmin, "createChannel", { name: `${P}-private`, kind: "PRIVATE", memberIds: [aditya.id] });
    const PRIV = priv.value?.data?.id as string;
    check("chat: an admin creates a private channel with a manager in it", priv.ok && !!PRIV, show(priv));
    const secret = await act(jAdmin, "sendMessage", { channelId: PRIV, body: `budget talk ${word} @kamal` });
    const SECRET = secret.value?.data?.id as string;
    check("chat: the admin posts in it", secret.ok && !!SECRET, show(secret));

    const r1 = await get(jKamal, `/api/chat/channels/${PRIV}/messages`);
    check("chat: a non-member can't read a private channel (API 404)", r1.status === 404, String(r1.status));
    const r2 = await get(jKamal, `/chat/${PRIV}`);
    check("chat: a non-member gets a not-found page for it", isNotFoundPage(r2), String(r2.status));
    check("chat: …and the page doesn't contain its messages", !r2.body.includes(word));
    const s1 = await act(jKamal, "sendMessage", { channelId: PRIV, body: "let me in" });
    check("chat: a non-member can't post in it", denied(s1), show(s1));
    const s2 = await act(jKamal, "sendMessage", { channelId: PRIV, body: "thread sneak", parentId: SECRET });
    check("chat: a non-member can't reply in its threads", denied(s2), show(s2));
    const s3 = await act(jKamal, "toggleReaction", { messageId: SECRET, emoji: "👍" });
    check("chat: a non-member can't react to its messages", denied(s3), show(s3));
    const r3 = await get(jKamal, `/api/chat/messages/${SECRET}/thread`);
    check("chat: a non-member can't open its threads (404)", r3.status === 404, String(r3.status));
    const s4 = await act(jKamal, "getChannelDetails", { channelId: PRIV });
    check("chat: a non-member can't see who is in it", denied(s4), show(s4));
    const s5 = await act(jKamal, "joinChannel", { channelId: PRIV });
    check("chat: nobody can join a private channel on their own", denied(s5), show(s5));
    const s6 = await act(jKamal, "addChannelMembers", { channelId: PRIV, userIds: [kamal.id] });
    check("chat: a non-member can't add themselves to it", denied(s6), show(s6));
    const s7 = await act(jKamal, "searchEverything", { q: word });
    check("chat: search doesn't show a non-member its messages", s7.ok && (s7.value?.data?.messages?.length ?? -1) === 0, show(s7));
    const s8 = await act(jAditya, "searchEverything", { q: word });
    check("chat: search shows a member its messages", s8.ok && (s8.value?.data?.messages?.length ?? 0) >= 1, show(s8));
    const mention = await db.notification.count({ where: { userId: kamal.id, type: "CHAT_MENTION", link: { contains: PRIV } } });
    check("chat: an @mention of someone outside a private channel doesn't notify them", mention === 0, String(mention));
    const browse = await act(jKamal, "browseChannels");
    check("chat: private channels aren't listed to non-members", browse.ok && !(browse.value?.data as { id: string }[]).some((c) => c.id === PRIV), show(browse));
    const r4 = await getJson(jKamal, "/api/chat/channels");
    check("chat: …nor in their conversation list", r4.status === 200 && !(r4.json?.channels ?? []).some((c: { id: string }) => c.id === PRIV), String(r4.status));
    const s9 = await act(jAditya, "deleteMessage", { messageId: SECRET });
    check("chat: a member can't delete someone else's message", denied(s9), show(s9));
    const s10 = await act(jAditya, "editMessage", { messageId: SECRET, body: "edited by someone else" });
    check("chat: nobody edits someone else's message", denied(s10), show(s10));
    const s11 = await act(jAditya, "removeChannelMember", { channelId: PRIV, userId: admin.id });
    check("chat: a member who didn't create a channel can't remove people from it", denied(s11), show(s11));

    // Direct messages are private even from admins.
    const dm = await act(jKamal, "openDirectMessage", { userIds: [aditya.id] });
    const DM = dm.value?.data?.id as string;
    const dmMsg = await act(jKamal, "sendMessage", { channelId: DM, body: `dm ${word}` });
    check("chat: a member opens a DM and writes in it", dm.ok && dmMsg.ok, show(dm) + " " + show(dmMsg));
    const again = await act(jAditya, "openDirectMessage", { userIds: [kamal.id] });
    check("chat: the same two people always get the same DM", again.value?.data?.id === DM, show(again));
    const r5 = await get(jAdmin, `/api/chat/channels/${DM}/messages`);
    check("chat: an admin can't read other people's DMs (404)", r5.status === 404, String(r5.status));
    const s12 = await act(jAdmin, "searchEverything", { q: `dm ${word}` });
    check("chat: …or find them in search", s12.ok && (s12.value?.data?.messages ?? []).every((m: { href: string }) => !m.href.includes(DM)), show(s12));
    const s13 = await act(jAdmin, "addChannelMembers", { channelId: DM, userIds: [admin.id] });
    check("chat: nobody can add themselves to someone's DM", denied(s13), show(s13));

    // Another company.
    const r6 = await get(jAcme, `/api/chat/channels/${gen}/messages`);
    check("chat: another company can't read our #general (404)", r6.status === 404, String(r6.status));
    const s14 = await act(jAcme, "sendMessage", { channelId: gen, body: "hello from acme" });
    check("chat: another company can't post in it", denied(s14), show(s14));
    const s15 = await act(jAcme, "openDirectMessage", { userIds: [kamal.id] });
    check("chat: another company can't DM our people", denied(s15), show(s15));
    const r7 = await getJson(jAcme, "/api/chat/channels");
    check("chat: another company's list has none of our channels", r7.status === 200 && !(r7.json?.channels ?? []).some((c: { id: string }) => [gen, PRIV, DM].includes(c.id)), String(r7.status));

    // Issue previews: only issues the reader can open are unfurled.
    const keyOf = async (id: string) => {
      const x = await db.ticket.findUniqueOrThrow({ where: { id }, select: { number: true, title: true, board: { select: { key: true } } } });
      return { key: `${x.board.key}-${x.number}`, title: x.title };
    };
    const hidden = await keyOf(t2.id);
    const unfurl = await act(jAdmin, "sendMessage", { channelId: gen, body: `please look at ${hidden.key}` });
    const UNF = unfurl.value?.data?.id as string;
    check("chat: the admin's own view previews the issue", unfurl.ok && (unfurl.value?.data?.issues ?? []).some((i: { key: string }) => i.key === hidden.key), show(unfurl));
    const r8 = await getJson(jKamal, `/api/chat/channels/${gen}/messages`);
    const seen = (r8.json?.messages ?? []).find((m: { id: string }) => m.id === UNF);
    check("chat: someone who can't open the issue sees no preview of it", !!seen && (seen.issues ?? []).length === 0, JSON.stringify(seen?.issues ?? null).slice(0, 80));
    check("chat: …and its title isn't anywhere in the response", !r8.body.includes(hidden.title), "");

    // Issue updates in a project channel: readers who can't open the issue see only that something changed.
    const proj = await act(jAdmin, "createChannel", { name: `${P}-updates`, kind: "PUBLIC", memberIds: [kamal.id] });
    const PROJ = proj.value?.data?.id as string;
    const link = await act(jAdmin, "updateChannel", { channelId: PROJ, projectId: design.projectId });
    check("chat: an admin links a channel to a project's issue updates", proj.ok && link.ok, show(proj) + " " + show(link));
    const secretTitle = `QA-PROBE chat secret ${word}`;
    const made = await act(jAdmin, "createTicket", { boardId: design.id, title: secretTitle });
    let event: any = null;
    for (let i = 0; i < 10 && !event; i++) {
      const r = await getJson(jKamal, `/api/chat/channels/${PROJ}/messages`);
      event = (r.json?.messages ?? []).find((m: { kind: string }) => m.kind === "ISSUE_EVENT");
      if (!event) await new Promise((res) => setTimeout(res, 500));
    }
    check("chat: a new issue posts an update to the linked channel", made.ok && !!event, show(made));
    check("chat: a reader who can't open the issue sees it as restricted, without its title", event?.issue?.restricted === true && !JSON.stringify(event).includes(secretTitle), JSON.stringify(event?.issue ?? null).slice(0, 80));
    const r9 = await getJson(jAdmin, `/api/chat/channels/${PROJ}/messages`);
    const adminEvent = (r9.json?.messages ?? []).find((m: { kind: string }) => m.kind === "ISSUE_EVENT");
    check("chat: someone who can open it sees the issue", adminEvent?.issue?.title === secretTitle, JSON.stringify(adminEvent?.issue ?? null).slice(0, 80));
    const s16 = await act(jKamal, "linkIssueToMessage", { messageId: UNF, ticketId: t2.id });
    check("chat: nobody can attach an issue they can't open to a message", denied(s16), show(s16));

    // Branding: admins only; logos are checked by their bytes.
    const before = await db.organization.findUniqueOrThrow({ where: { id: org }, select: { name: true, logoVersion: true, brandColor: true } });
    const b1 = await actForm(jKamal, "updateWorkspaceBranding", { name: "Hacked Inc", brandColor: "#000000" });
    const after1 = await db.organization.findUniqueOrThrow({ where: { id: org }, select: { name: true } });
    check("branding: a member can't change the company name or logo", denied(b1) && after1.name === before.name, show(b1));
    const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], { type: "image/png" });
    const b2 = await actForm(jAdmin, "updateWorkspaceBranding", { name: before.name, brandColor: "", logo: svg });
    check("branding: an SVG (or anything that isn't PNG/JPEG/WebP) is refused, whatever it claims to be", denied(b2), show(b2));
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const b3 = await actForm(jAdmin, "updateWorkspaceBranding", { name: before.name, brandColor: "#2563EB", logo: new Blob([png], { type: "image/png" }) });
    check("branding: an admin uploads a PNG logo and a colour", b3.ok && !!b3.value?.data?.logoUrl, show(b3));
    const logoUrl = b3.value?.data?.logoUrl as string | undefined;
    const signedOut = logoUrl ? await fetch(BASE + logoUrl) : null;
    check(
      "branding: the logo is served to anyone (for invites), as an image that can't run scripts",
      signedOut?.status === 200 && signedOut.headers.get("content-type") === "image/png" && signedOut.headers.get("x-content-type-options") === "nosniff" && /sandbox/.test(signedOut.headers.get("content-security-policy") ?? ""),
      String(signedOut?.status),
    );
    const otherOrgLogo = await fetch(`${BASE}/api/public/logo/${acme.organizationId}`);
    check("branding: a company without a logo has none to fetch (404)", otherOrgLogo.status === 404, String(otherOrgLogo.status));
    const acmeBefore = await db.organization.findUniqueOrThrow({ where: { id: acme.organizationId }, select: { name: true, brandColor: true } });
    const b4 = await actForm(jAcme, "updateWorkspaceBranding", { name: "Acme Renamed By Probe" });
    const ours = await db.organization.findUniqueOrThrow({ where: { id: org }, select: { name: true } });
    check("branding: another company's admin can only ever change their own company", ours.name === before.name, show(b4));
    // Put things back.
    await db.organization.update({ where: { id: org }, data: { logoVersion: before.logoVersion, brandColor: before.brandColor } });
    if (!before.logoVersion) await db.organizationLogo.deleteMany({ where: { organizationId: org } });
    await db.organization.update({ where: { id: acme.organizationId }, data: acmeBefore });

    await db.notification.deleteMany({ where: { OR: [{ link: { contains: "/chat/" }, createdAt: { gte: new Date(Date.now() - 3_600_000) } }, { ticket: { title: { startsWith: "QA-PROBE chat" } } }] } });
    await db.ticket.deleteMany({ where: { title: { startsWith: "QA-PROBE chat" } } });
    await db.message.deleteMany({ where: { id: { in: [UNF].filter(Boolean) } } });
    await db.channel.deleteMany({ where: { id: { in: [PRIV, PROJ, DM].filter(Boolean) } } });
  }

  // ── Work flow W3/W4: lists, filters, bulk edit, CSV, saved filters, sprints ──
  {
    // Seeded issues share one createdAt: the number breaks the tie, so d2 is always a not-done issue (DEV-2).
    const devTickets = await db.ticket.findMany({ where: { boardId: dev.id, type: { notIn: ["EPIC", "SUBTASK"] } }, orderBy: [{ createdAt: "asc" }, { number: "asc" }], take: 3, include: { board: { select: { key: true } } } });
    const [d1, d2, d3] = devTickets;
    const keyOf = (t: { number: number; board: { key: string } }) => `${t.board.key}-${t.number}`;
    const t1Key = `${design.key}-${t1.number}`, t2Key = `${design.key}-${t2.number}`;

    // Lists and exports show only issues the person can open.
    for (const view of ["list", "backlog", "reports"]) check(`W3: MEMBER kamal: /board/<Design>/${view} is not-found`, isNotFoundPage(await get(jKamal, `/board/${design.id}/${view}`)));
    const all = await get(jKamal, "/issues");
    check("W3: /issues shows kamal's assigned Design issue but not a hidden one", all.status === 200 && all.body.includes(t1Key) && !all.body.includes(t2Key), `status ${all.status}`);
    const csv = await get(jKamal, "/api/issues/export");
    check("W3: CSV export has the assigned Design issue, not the hidden one", csv.status === 200 && csv.body.includes(t1Key) && !csv.body.includes(t2Key), `status ${csv.status}`);
    check("W3: CSV export of the Design board is refused for kamal", (await get(jKamal, `/api/issues/export?boardId=${design.id}`)).status === 404);
    check("W3: CSV export signed out = 401", (await get(null, "/api/issues/export")).status === 401);
    const formula = await db.ticket.update({ where: { id: d3.id }, data: { title: "=HYPERLINK(\"http://evil.example\")" } });
    const csvDev = await get(jAdmin, `/api/issues/export?boardId=${dev.id}&q=HYPERLINK`);
    check("W3: CSV export neutralises spreadsheet formulas", csvDev.body.includes(`"'=HYPERLINK(""http://evil.example"")"`), csvDev.body.slice(0, 160));
    await db.ticket.update({ where: { id: d3.id }, data: { title: d3.title } });
    void formula;
    const crossCsv = await get(jAcme, `/api/issues/export?boardId=${dev.id}`);
    check("CROSS-TENANT acme.dev: CSV export of an Imaginum board = 404", crossCsv.status === 404, String(crossCsv.status));
    const page = await act(jKamal, "loadIssuePage", { boardId: design.id, query: "", offset: 0 });
    check("W3: loadIssuePage for a board kamal can't open is refused", denied(page), show(page));

    // Bulk edit: all or nothing on access, and the same rules as single edits.
    const before3 = await db.ticket.findMany({ where: { id: { in: [d1.id, t2.id] } }, select: { id: true, priority: true } });
    const mixed = await act(jKamal, "bulkEditIssues", { ticketIds: [d1.id, t2.id], change: { field: "priority", priority: "URGENT" } });
    const after3 = await db.ticket.findMany({ where: { id: { in: [d1.id, t2.id] } }, select: { id: true, priority: true } });
    check("W3: bulk edit with one hidden issue is refused and changes nothing", denied(mixed) && JSON.stringify(before3) === JSON.stringify(after3), show(mixed));
    const okBulk = await act(jKamal, "bulkEditIssues", { ticketIds: [d1.id, d2.id], change: { field: "priority", priority: "HIGH" } });
    check("W3: bulk edit on issues kamal can open works", okBulk.ok && (await db.ticket.count({ where: { id: { in: [d1.id, d2.id] }, priority: "HIGH" } })) === 2, show(okBulk));
    check("W3: bulk edit logs activity per issue", (await db.activityLog.count({ where: { ticketId: { in: [d1.id, d2.id] }, action: "PRIORITY_CHANGED", userId: kamal.id, createdAt: { gte: new Date(Date.now() - 60_000) } } })) >= 1);
    const noAccessAssignee = await act(jAdmin, "bulkEditIssues", { ticketIds: [t2.id], change: { field: "assignee", userId: kamal.id } });
    check("W3: bulk assign to someone who can't open the board is refused", denied(noAccessAssignee), show(noAccessAssignee));
    const tooMany = await act(jAdmin, "bulkEditIssues", { ticketIds: Array.from({ length: 101 }, (_, i) => `cqaprobe${String(i).padStart(17, "0")}`), change: { field: "priority", priority: "LOW" } });
    check("W3: bulk edit of more than 100 issues is refused", denied(tooMany), show(tooMany));
    const xtBulk = await act(jAcme, "bulkEditIssues", { ticketIds: [d1.id], change: { field: "priority", priority: "LOW" } });
    check("CROSS-TENANT acme.dev: bulk edit of an Imaginum issue refused", denied(xtBulk) && (await db.ticket.findUniqueOrThrow({ where: { id: d1.id } })).priority === "HIGH", show(xtBulk));

    // Saved filters: private by default, shared ones to people who can open the board.
    const mine = await act(jKamal, "saveFilter", { boardId: dev.id, name: "QA-PROBE private", query: "assignee=me", shared: false });
    const team = await act(jKamal, "saveFilter", { boardId: dev.id, name: "QA-PROBE shared", query: "priority=high&bogus=1", shared: true });
    check("W3: kamal saves a private and a shared filter on Dev", mine.ok && team.ok, `${show(mine)} ${show(team)}`);
    check("W3: saved filter queries are cleaned (unknown keys dropped)", team.value?.data?.query === "priority=HIGH", JSON.stringify(team.value?.data?.query));
    const seen = await act(jAditya, "listSavedFilters", { boardId: dev.id });
    const names = (seen.value?.data ?? []).map((f: { name: string }) => f.name);
    check("W3: a teammate sees the shared filter but not the private one", seen.ok && names.includes("QA-PROBE shared") && !names.includes("QA-PROBE private"), JSON.stringify(names));
    const onDesign = await act(jKamal, "saveFilter", { boardId: design.id, name: "QA-PROBE nope", query: "", shared: true });
    check("W3: saving a filter on a board kamal can't open is refused", denied(onDesign), show(onDesign));
    const listDesign = await act(jKamal, "listSavedFilters", { boardId: design.id });
    check("W3: listing filters of a board kamal can't open is refused", denied(listDesign), show(listDesign));
    const delOther = await act(jAditya, "deleteSavedFilter", { filterId: team.value?.data?.id });
    check("W3: a non-owner MANAGER can't delete someone's filter", denied(delOther) && !!(await db.savedFilter.findUnique({ where: { id: team.value?.data?.id ?? "x" } })), show(delOther));
    const xtFilter = await act(jAcme, "listSavedFilters", { boardId: dev.id });
    check("CROSS-TENANT acme.dev: listing an Imaginum board's filters refused", denied(xtFilter), show(xtFilter));

    // Sprints: managers run them, everyone on the board plans.
    await db.board.update({ where: { id: dev.id }, data: { type: "SCRUM" } });
    try {
      const memberSprint = await act(jKamal, "createSprint", { boardId: dev.id });
      check("W4: MEMBER can't create a sprint", denied(memberSprint), show(memberSprint));
      const designSprint = await act(jAditya, "createSprint", { boardId: design.id });
      check("W4: MANAGER without access to Design can't create a sprint there", denied(designSprint), show(designSprint));
      const sp = await act(jAditya, "createSprint", { boardId: dev.id, goal: "QA-PROBE goal" });
      check("W4: MANAGER creates a sprint on Dev", sp.ok, show(sp));
      const sprintId = sp.value?.data?.id as string;
      const plan = await act(jKamal, "setTicketSprint", { ticketId: d1.id, sprintId });
      check("W4: MEMBER plans an issue into the sprint", plan.ok && (await db.ticket.findUniqueOrThrow({ where: { id: d1.id } })).sprintId === sprintId, show(plan));
      const pts = await act(jKamal, "setStoryPoints", { ticketId: d1.id, points: 5 });
      check("W4: MEMBER estimates an issue", pts.ok, show(pts));
      const hiddenPts = await act(jKamal, "setStoryPoints", { ticketId: t2.id, points: 3 });
      check("W4: estimating a hidden issue is refused", denied(hiddenPts), show(hiddenPts));
      const hiddenRank = await act(jKamal, "rankIssue", { ticketId: t2.id, sprintId: null, prevId: null, nextId: null });
      check("W4: ranking a hidden issue is refused", denied(hiddenRank), show(hiddenRank));
      const assignedRank = await act(jKamal, "setTicketSprint", { ticketId: t1.id, sprintId: null });
      check("W4: planning needs board access, not just being assigned", denied(assignedRank), show(assignedRank));
      const crossSprint = await act(jAdmin, "setTicketSprint", { ticketId: t1.id, sprintId });
      check("W4: an issue can't join another board's sprint", denied(crossSprint), show(crossSprint));
      const memberStart = await act(jKamal, "startSprint", { sprintId });
      check("W4: MEMBER can't start a sprint", denied(memberStart), show(memberStart));
      const xtStart = await act(jAcme, "startSprint", { sprintId });
      check("CROSS-TENANT acme.dev: starting an Imaginum sprint refused", denied(xtStart), show(xtStart));
      const start = await act(jAditya, "startSprint", { sprintId });
      const started = await db.sprint.findUniqueOrThrow({ where: { id: sprintId } });
      check("W4: MANAGER starts the sprint; it snapshots its commitment", start.ok && started.state === "ACTIVE" && started.committedIssues === 1 && started.committedPoints === 5, show(start));
      const second = await act(jAditya, "createSprint", { boardId: dev.id });
      const secondStart = await act(jAditya, "startSprint", { sprintId: second.value?.data?.id });
      check("W4: a second sprint can't start while one is active", denied(secondStart), show(secondStart));
      const boardPage = await get(jAdmin, `/board/${dev.id}`);
      check("W4: the Scrum board shows the sprint's issue and not the backlog's", boardPage.body.includes(d1.title) && !boardPage.body.includes(d2.title));
      const doneCol = dev.columns.find((c) => c.category === "DONE")!;
      const mv = await act(jKamal, "moveTicket", { ticketId: d1.id, toColumnId: doneCol.id, toOrder: 0 });
      const ev = await db.sprintEvent.findFirst({ where: { sprintId, ticketId: d1.id, kind: "DONE" } });
      check("W4: finishing a sprint issue is recorded for the burndown", mv.ok && ev?.points === -5 && ev.issues === -1, `${show(mv)} ${JSON.stringify(ev)}`);
      const reports = await get(jAdmin, `/board/${dev.id}/reports`);
      check("W4: the Reports tab renders the burndown", reports.status === 200 && reports.body.includes("Burndown"), String(reports.status));
      const memberComplete = await act(jKamal, "completeSprint", { sprintId, moveTo: "backlog" });
      check("W4: MEMBER can't complete a sprint", denied(memberComplete), show(memberComplete));
      await db.ticket.update({ where: { id: d2.id }, data: { sprintId } });
      const complete = await act(jAditya, "completeSprint", { sprintId, moveTo: "backlog" });
      const closed = await db.sprint.findUniqueOrThrow({ where: { id: sprintId } });
      const d2After = await db.ticket.findUniqueOrThrow({ where: { id: d2.id } });
      const d1After = await db.ticket.findUniqueOrThrow({ where: { id: d1.id } });
      check("W4: completing keeps done work in the sprint and moves the rest", complete.ok && closed.state === "CLOSED" && closed.completedPoints === 5 && d1After.sprintId === sprintId && d2After.sprintId === null, show(complete));
      const toKanban = await act(jAditya, "updateBoard", { boardId: dev.id, name: dev.name, key: dev.key, type: "KANBAN" });
      check("W4: a manager can switch the board back to Kanban when no sprint runs", toKanban.ok, show(toKanban));
      void keyOf;
    } finally {
      await db.ticket.updateMany({ where: { boardId: dev.id }, data: { sprintId: null } });
      await db.ticket.updateMany({ where: { id: { in: devTickets.map((t) => t.id) } }, data: { storyPoints: null } });
      for (const t of devTickets) await db.ticket.update({ where: { id: t.id }, data: { columnId: t.columnId, order: t.order, priority: t.priority, completedAt: t.completedAt } });
      await db.sprint.deleteMany({ where: { boardId: dev.id } });
      await db.board.update({ where: { id: dev.id }, data: { type: "KANBAN" } });
      await db.savedFilter.deleteMany({ where: { name: { startsWith: "QA-PROBE" } } });
    }
  }

  // ── W5 moves, imports, default access, audit log, GitHub, workspace deletion ──
  {
    for (const p of ["/import", "/admin/audit"]) await get(jAdmin, p);
    // The staff console's actions compile with its page, which only IFlow staff can open.
    await db.user.update({ where: { id: sarthak.id }, data: { isPlatformAdmin: true, mustChangePassword: false } });
    await get(await login("sarthak"), `/platform/orgs/${acme.organizationId}`);
    await db.user.update({ where: { id: sarthak.id }, data: { isPlatformAdmin: false } });
    IDS = actionIds();
    const need = ["importIssuesBatch", "getImportOptions", "finishImport", "moveIssueToBoard", "getMoveTargets", "updateDefaultBoardAccess", "disconnectGithub", "syncGithub", "scheduleWorkspaceDeletion", "deleteWorkspaceNow", "cancelWorkspaceDeletion"];
    const missing = need.filter((n) => !IDS[n]);
    check("W5: the new actions are in the manifest", missing.length === 0, missing.join(", "));
    const acmeAdmin = await db.user.findUniqueOrThrow({ where: { username: "acme.admin" } });
    await db.user.update({ where: { id: acmeAdmin.id }, data: { mustChangePassword: false, isActive: true } });
    const jAcmeAdmin = await login("acme.admin");
    const devCol = dev.columns.find((c) => c.category === "TODO") ?? dev.columns[0]!;
    const row = (ref: string, extra: Record<string, unknown> = {}) => ({
      ref, title: `QA-PROBE import ${ref}`, description: null, type: "TASK", priority: "MEDIUM", columnId: devCol.id, assigneeId: null,
      labels: [], dueDate: null, storyPoints: null, parentRef: null, comments: [], createdAt: null, resolvedAt: null, ...extra,
    });
    const imported = (ref: string) => db.ticket.findFirst({ where: { importedFrom: `jira:${ref}` } });
    const installation = await db.githubInstallation.create({ data: { organizationId: org, installationId: `8${Date.now()}`.slice(0, 12), accountLogin: "qa-probe", accountType: "Organization" } });
    const orgBefore = await db.organization.findUniqueOrThrow({ where: { id: org }, select: { memberBoardAccess: true, managerBoardAccess: true } });
    const acmeOrg = await db.organization.findUniqueOrThrow({ where: { id: acme.organizationId } });
    try {
      if (missing.length === 0) {
        // Import: admins and managers of the board only; columns and assignees from this company only.
        const m1 = await act(jKamal, "importIssuesBatch", { boardId: dev.id, source: "jira", issues: [row("QAPROBE-1")] });
        check("W5 import: MEMBER can't import", denied(m1) && !(await imported("QAPROBE-1")), show(m1));
        const m2 = await act(jAditya, "importIssuesBatch", { boardId: design.id, source: "jira", issues: [row("QAPROBE-2", { columnId: design.columns[0]!.id })] });
        check("W5 import: MANAGER can't import into a board they can't open", denied(m2) && !(await imported("QAPROBE-2")), show(m2));
        const m3 = await act(jAditya, "importIssuesBatch", { boardId: dev.id, source: "jira", issues: [row("QAPROBE-3", { columnId: design.columns[0]!.id })] });
        check("W5 import: a column from another board is refused", denied(m3) && !(await imported("QAPROBE-3")), show(m3));
        const m4 = await act(jAcmeAdmin, "importIssuesBatch", { boardId: dev.id, source: "jira", issues: [row("QAPROBE-4")] });
        check("CROSS-TENANT acme.admin: importing into an Imaginum board refused", denied(m4) && !(await imported("QAPROBE-4")), show(m4));
        const m5 = await act(jAditya, "importIssuesBatch", { boardId: dev.id, source: "jira", issues: [row("QAPROBE-5", { assigneeId: acmeAdmin.id })] });
        const t5 = await imported("QAPROBE-5");
        check("W5 import: MANAGER imports; an assignee from another company is dropped", m5.ok && !!t5 && t5.assigneeId === null && t5.organizationId === org, show(m5));
        const again = await act(jAditya, "importIssuesBatch", { boardId: dev.id, source: "jira", issues: [row("QAPROBE-5")] });
        check("W5 import: the same issue again is skipped", again.ok && again.value?.data?.skipped === 1 && (await db.ticket.count({ where: { importedFrom: "jira:QAPROBE-5" } })) === 1, show(again));
        const opts = await act(jKamal, "getImportOptions");
        check("W5 import: MEMBER gets no import options", denied(opts), show(opts));
        const fin = await act(jKamal, "finishImport", { boardId: dev.id, source: "jira", created: 1, skipped: 0 });
        check("W5 import: MEMBER can't write the import audit entry", denied(fin), show(fin));

        // Move: needs both boards.
        const mv1 = await act(jKamal, "moveIssueToBoard", { ticketId: t5!.id, toBoardId: design.id });
        check("W5 move: MEMBER can't move an issue to a board they can't open", denied(mv1) && (await db.ticket.findUniqueOrThrow({ where: { id: t5!.id } })).boardId === dev.id, show(mv1));
        const mv2 = await act(jKamal, "moveIssueToBoard", { ticketId: t1.id, toBoardId: dev.id });
        check("W5 move: being assigned isn't enough to move it off a board you can't open", denied(mv2) && (await db.ticket.findUniqueOrThrow({ where: { id: t1.id } })).boardId === design.id, show(mv2));
        const mv3 = await act(jAcmeAdmin, "moveIssueToBoard", { ticketId: t5!.id, toBoardId: dev.id });
        check("CROSS-TENANT acme.admin: moving an Imaginum issue refused", denied(mv3), show(mv3));
        const targets = await act(jKamal, "getMoveTargets", { ticketId: t5!.id });
        check("W5 move: move targets list only boards the person can open", targets.ok && !(targets.value?.data ?? []).some((b: { id: string }) => b.id === design.id), show(targets));

        // Default access: admins only.
        const da = await act(jAditya, "updateDefaultBoardAccess", { member: "NONE", manager: "NONE" });
        const daAfter = await db.organization.findUniqueOrThrow({ where: { id: org }, select: { memberBoardAccess: true } });
        check("W5 defaults: MANAGER can't change default board access", denied(da) && daAfter.memberBoardAccess === orgBefore.memberBoardAccess, show(da));

        // GitHub: admins of the company only.
        const gd = await act(jAditya, "disconnectGithub", { id: installation.id });
        check("W5 GitHub: MANAGER can't disconnect GitHub", denied(gd) && (await db.githubInstallation.count({ where: { id: installation.id } })) === 1, show(gd));
        const gx = await act(jAcmeAdmin, "disconnectGithub", { id: installation.id });
        check("CROSS-TENANT acme.admin: disconnecting Imaginum's GitHub refused", denied(gx) && (await db.githubInstallation.count({ where: { id: installation.id } })) === 1, show(gx));
        const gs = await act(jKamal, "syncGithub", { id: installation.id });
        check("W5 GitHub: MEMBER can't sync GitHub", denied(gs), show(gs));

        // Workspace deletion: IFlow staff only.
        const sd = await act(jAdmin, "scheduleWorkspaceDeletion", { orgId: acmeOrg.id, confirm: acmeOrg.slug });
        const acmeAfter = await db.organization.findUniqueOrThrow({ where: { id: acmeOrg.id } });
        check("W5 deletion: a company admin can't schedule a workspace deletion", denied(sd) && acmeAfter.status === acmeOrg.status && !acmeAfter.deletionScheduledAt, show(sd));
        const own = await act(jAcmeAdmin, "scheduleWorkspaceDeletion", { orgId: acmeOrg.id, confirm: acmeOrg.slug });
        check("W5 deletion: not even for their own workspace", denied(own) && !(await db.organization.findUniqueOrThrow({ where: { id: acmeOrg.id } })).deletionScheduledAt, show(own));
        const dn = await act(jAdmin, "deleteWorkspaceNow", { orgId: acmeOrg.id, confirm: acmeOrg.slug });
        check("W5 deletion: a company admin can't delete a workspace", denied(dn) && (await db.organization.count({ where: { id: acmeOrg.id } })) === 1, show(dn));
      }

      // Audit log: admins of the company, their own company's entries only.
      const csvKamal = await get(jKamal, "/api/admin/audit");
      check("W5 audit: MEMBER can't download the audit log", csvKamal.status === 404, String(csvKamal.status));
      const csvAcme = await get(jAcmeAdmin, "/api/admin/audit");
      check("CROSS-TENANT acme.admin: the audit CSV has no Imaginum entries", csvAcme.status === 200 && !csvAcme.body.includes("QA-PROBE") && !csvAcme.body.includes("Imaginum Admin"), String(csvAcme.status));
      const pageKamal = await get(jKamal, "/admin/audit");
      const sentAway = (r: { status: number; body: string }) => (r.status >= 300 && r.status < 400) || r.body.includes("NEXT_REDIRECT;replace;/overview");
      check("W5 audit: MEMBER is sent away from the audit page", sentAway(pageKamal), String(pageKamal.status));
      const importKamal = await get(jKamal, "/import");
      check("W5 import: MEMBER is sent away from the import page", sentAway(importKamal), String(importKamal.status));
    } finally {
      await db.ticket.deleteMany({ where: { importedFrom: { startsWith: "jira:QAPROBE-" } } });
      await db.githubInstallation.deleteMany({ where: { id: installation.id } });
      await db.organization.update({ where: { id: org }, data: orgBefore });
      await db.organization.update({ where: { id: acmeOrg.id }, data: { status: acmeOrg.status, deletionScheduledAt: null, statusBeforeDeletion: null } });
    }
  }

  // ── QA-02 staff takeover ──
  await db.user.update({ where: { id: sarthak.id }, data: { isPlatformAdmin: true } });
  const sel = { passwordHash: true, role: true, isActive: true, email: true, accessibleBoards: { select: { id: true } } } as const;
  const before = await db.user.findUniqueOrThrow({ where: { id: sarthak.id }, select: sel });
  const rp = await act(jAdmin, "resetPassword", { userId: sarthak.id, newTempPassword: "QaTakeover-123456!" });
  const ur = await act(jAdmin, "updateUserRole", { userId: sarthak.id, newRole: "MANAGER" });
  const da = await act(jAdmin, "deactivateUser", { userId: sarthak.id });
  const ub = IDS.updateUserBoards ? await act(jAdmin, "updateUserBoards", { userId: sarthak.id, boardIds: [] }) : null;
  const em = IDS.saveMemberEmail ? await act(jAdmin, "saveMemberEmail", { userId: sarthak.id, email: "attacker-qa@example.test" }) : null;
  const afterS = await db.user.findUniqueOrThrow({ where: { id: sarthak.id }, select: sel });
  check("QA-02: tenant admin cannot reset a staff user's password", denied(rp) && afterS.passwordHash === before.passwordHash, show(rp));
  check("QA-02: tenant admin cannot change a staff user's role", denied(ur) && afterS.role === before.role, show(ur));
  check("QA-02: tenant admin cannot deactivate a staff user", denied(da) && afterS.isActive, show(da));
  if (ub) check("QA-02: tenant admin cannot change a staff user's board access", denied(ub) && afterS.accessibleBoards.length === before.accessibleBoards.length, show(ub));
  else check("QA-02: updateUserBoards present in manifest", false, "open /people or /admin first");
  if (em) check("QA-02: tenant admin cannot change a staff user's email", denied(em) && afterS.email === before.email, show(em));
  else check("QA-02: saveMemberEmail present in manifest", false, "open /meetings first");
  // A staff actor (isPlatformAdmin, re-read from the DB) may still manage staff.
  await db.user.update({ where: { id: admin.id }, data: { isPlatformAdmin: true } });
  try {
    const srp = await act(jAdmin, "resetPassword", { userId: sarthak.id, newTempPassword: "QaStaffReset-123456!" });
    const sur = await act(jAdmin, "updateUserRole", { userId: sarthak.id, newRole: "MANAGER" });
    const after2 = await db.user.findUniqueOrThrow({ where: { id: sarthak.id }, select: { passwordHash: true, role: true } });
    check("QA-02 (control): a staff actor can reset a staff user's password", srp.ok && after2.passwordHash !== before.passwordHash, show(srp));
    check("QA-02 (control): a staff actor can change a staff user's role", sur.ok && after2.role === "MANAGER", show(sur));
  } finally {
    await db.user.update({ where: { id: admin.id }, data: { isPlatformAdmin: false } });
  }

  // ── QA-03 deployments, QA-20 redirect ──
  if (IDS.getDeploymentStatuses) {
    const dep = await act(jAcme, "getDeploymentStatuses");
    const leaked = !!dep.value && (dep.value.frontend || dep.value.backend);
    check("QA-03: tenant user gets no vendor deployment data", !leaked, show(dep));
  }
  const redir = await get(jKamal, "/login?callbackUrl=%2F%09%2Fevil.example");
  check("QA-20: callbackUrl with TAB does not redirect off-site", !/NEXT_REDIRECT;replace;\/(\\\\t|\\t|\t)\/evil/.test(redir.body) && !(redir.location ?? "").includes("evil"));

  // cleanup (scratch DB)
  await db.user.update({ where: { id: sarthak.id }, data: { isPlatformAdmin: false, isActive: true, role: before.role, passwordHash: before.passwordHash, mustChangePassword: false, email: before.email, accessibleBoards: { set: before.accessibleBoards } } });
  await db.ticket.deleteMany({ where: { title: { startsWith: "QA-PROBE" } } });
  await db.notification.deleteMany({ where: { comment: { body: { startsWith: "QA-PROBE" } } } });
  await db.comment.deleteMany({ where: { body: { startsWith: "QA-PROBE" } } });
  await db.environment.deleteMany({ where: { id: { in: [envA.id, envB.id] } } });
  await db.notebook.deleteMany({ where: { id: { in: [nb1.id, nb2.id] } } });

  console.log(`\n${pass} passed, ${fail} failed`);
}

main()
  .catch((e) => { console.error(e); fail++; })
  .finally(async () => { await db.$disconnect(); process.exit(fail ? 1 : 0); });
