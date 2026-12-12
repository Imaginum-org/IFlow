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
  for (const p of [`/board/${dev.id}`, "/environments", `/environments/${envA.id}`, "/wiki", "/people", "/admin", "/meetings", "/overview"]) await get(jAdmin, p);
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
