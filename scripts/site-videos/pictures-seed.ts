/**
 * More of the fictional workspace, for the pictures in IFlow's docs: a Scrum board with sprints, an
 * epic with dates, releases, teams, expenses, environments, chat and an audit log. Run it after
 * seed.ts, on the same local demo database.
 */
import { PrismaClient } from "@prisma/client";
import { encryptValue } from "@/lib/encryption";
if (!process.env.DATABASE_URL?.includes("127.0.0.1:55439/iflow_demo")) throw new Error("demo database only");
const db = new PrismaClient();
const D = 864e5, now = Date.now(), at = (d: number) => new Date(now + d * D);
const O = { organizationId: "org_brightside" };

async function main() {
  if (await db.board.count({ where: { key: "APP" } })) return console.log("already there");
  const u = Object.fromEntries((await db.user.findMany()).map((x) => [x.username, x]));
  const { sana, dev, rahul, meera, anika } = u as Record<string, (typeof u)[string]>;
  const project = await db.project.findFirstOrThrow();
  const web = await db.board.findFirstOrThrow({ where: { key: "WEB" }, include: { columns: true } });
  const webCol = (n: string) => web.columns.find((c) => c.name === n)!.id;
  const labels = Object.fromEntries((await db.label.findMany()).map((l) => [l.name, l.id]));

  // The website board: an epic, dates, sub-tasks, two releases, logged time.
  const T = Object.fromEntries((await db.ticket.findMany({ where: { boardId: web.id } })).map((t) => [t.title, t]));
  const epic = await db.ticket.create({ data: { ...O, boardId: web.id, columnId: webCol("In Progress"), title: "New checkout", type: "EPIC", priority: "HIGH", department: "DEV", order: 40, rank: 40, assigneeId: dev!.id, createdById: dev!.id, startDate: at(-12), dueDate: at(16) } });
  const epic2 = await db.ticket.create({ data: { ...O, boardId: web.id, columnId: webCol("To Do"), title: "Welcome and onboarding", type: "EPIC", priority: "MEDIUM", department: "DESIGN", order: 41, rank: 41, assigneeId: anika!.id, createdById: dev!.id } });
  const plan: [string, string, number, number][] = [["Checkout: payment step", epic.id, -8, 2], ["Coupon field states", epic.id, -3, 3], ["Order history empty state", epic.id, 4, 9], ["Fix Safari date picker", epic.id, -1, 2], ["Onboarding checklist", epic2.id, -6, 1], ["Invite flow emails", epic2.id, 1, 6], ["Pricing page copy", epic2.id, 2, 5]];
  const v1 = await db.version.create({ data: { ...O, boardId: web.id, name: "Spring launch", description: "The new storefront goes live", startDate: at(-20), releaseDate: at(12) } });
  const v2 = await db.version.create({ data: { ...O, boardId: web.id, name: "v1.1", description: "Small things after launch", releaseDate: at(34) } });
  for (const [title, parentId, from, to] of plan) await db.ticket.update({ where: { id: T[title]!.id }, data: { parentId, startDate: at(from), dueDate: at(to), fixVersionId: title === "Order history empty state" ? v2.id : v1.id } });
  for (const title of ["Team wiki templates", "Audit log export"]) await db.ticket.update({ where: { id: T[title]!.id }, data: { fixVersionId: v1.id, completedAt: at(-2) } });
  const pay = T["Checkout: payment step"]!;
  await db.ticket.update({ where: { id: pay.id }, data: { storyPoints: 5, estimateMinutes: 960, remainingMinutes: 420 } });
  await db.workLog.create({ data: { ...O, ticketId: pay.id, userId: rahul!.id, minutes: 540, note: "Card form and errors", startedAt: at(-1) } });
  for (const [i, title] of ["Card form", "UPI", "Saved methods"].entries()) await db.ticket.create({ data: { ...O, boardId: web.id, columnId: webCol(i ? "To Do" : "Shipped"), title, type: "SUBTASK", priority: "MEDIUM", department: "DEV", order: 50 + i, rank: 50 + i, parentId: pay.id, assigneeId: rahul!.id, createdById: rahul!.id, completedAt: i ? null : at(-1) } });

  // A Scrum board with three finished sprints, one running and one being planned.
  const app = await db.board.create({ data: { ...O, name: "Mobile app", slug: "mobile-app", key: "APP", department: "DEV", type: "SCRUM", projectId: project.id, members: { connect: [sana, dev, rahul, meera, anika].map((x) => ({ id: x!.id })) },
    columns: { create: [["Backlog", "BACKLOG"], ["To Do", "TODO"], ["In Progress", "IN_PROGRESS"], ["In Review", "IN_REVIEW"], ["Done", "DONE"]].map(([name, category], order) => ({ ...O, name: name!, order, category: category as never })) } }, include: { columns: true } });
  const col = (n: string) => app.columns.find((c) => c.name === n)!.id;
  const sprint = (name: string, state: "CLOSED" | "ACTIVE" | "FUTURE", from: number, to: number, x: object = {}) => db.sprint.create({ data: { ...O, boardId: app.id, name, state, startDate: at(from), endDate: at(to), createdById: dev!.id, createdAt: at(from - 1), ...x } });
  for (const [i, [c, d]] of ([[24, 19], [26, 25], [28, 26]] as const).entries()) await sprint(`Sprint ${i + 1}`, "CLOSED", -50 + i * 14, -37 + i * 14, { completedAt: at(-37 + i * 14), committedPoints: c, completedPoints: d, committedIssues: 8, completedIssues: 7 });
  const s4 = await sprint("Sprint 4", "ACTIVE", -8, 5, { goal: "People can sign in and see their orders", committedPoints: 27, committedIssues: 8 });
  const s5 = await sprint("Sprint 5", "FUTURE", 6, 19);
  const rows: [string, string, "STORY" | "TASK" | "BUG", number, string | null, keyof typeof u, number?][] = [
    ["Sign in with a code", "Done", "STORY", 5, s4.id, "rahul", -6], ["Order list", "Done", "STORY", 5, s4.id, "meera", -4], ["App icon and splash screen", "Done", "TASK", 2, s4.id, "anika", -3], ["Order details", "In Review", "STORY", 3, s4.id, "meera"],
    ["Push notifications", "In Progress", "STORY", 5, s4.id, "rahul"], ["Crash when offline", "In Progress", "BUG", 3, s4.id, "rahul"], ["Track a delivery on the map", "To Do", "STORY", 3, s4.id, "dev"], ["Empty states", "To Do", "TASK", 1, s4.id, "anika"],
    ["Pay with a saved card", "To Do", "STORY", 5, s5.id, "rahul"], ["Rate an order", "To Do", "STORY", 3, s5.id, "meera"], ["Bigger text setting", "To Do", "TASK", 2, s5.id, "anika"],
    ["Gift cards", "Backlog", "STORY", 8, null, "dev"], ["Search by photo", "Backlog", "STORY", 8, null, "meera"], ["Dark colours", "Backlog", "TASK", 3, null, "anika"], ["Slow scrolling on old phones", "Backlog", "BUG", 3, null, "rahul"]];
  for (const [i, [title, column, type, storyPoints, sprintId, who, done]] of rows.entries()) {
    const t = await db.ticket.create({ data: { ...O, boardId: app.id, columnId: col(column), title, type, storyPoints, sprintId, priority: type === "BUG" ? "HIGH" : "MEDIUM", department: "DEV", order: i, rank: i, assigneeId: u[who]!.id, createdById: dev!.id, createdAt: at(-12), completedAt: done ? at(done) : null, labels: { connect: type === "BUG" ? [{ id: labels.Bug! }] : [{ id: labels.Feature! }] } } });
    if (done) await db.sprintEvent.create({ data: { ...O, sprintId: s4.id, ticketId: t.id, actorId: u[who]!.id, kind: "DONE", points: -storyPoints, issues: -1, at: at(done) } });
  }

  // Teams, expenses, environments.
  for (const [name, description, people] of [["Storefront", "The website and everything a customer sees", [dev, rahul, anika]], ["Mobile", "The phone app", [rahul, meera]], ["Design", "How it looks and reads", [anika]]] as const) await db.team.create({ data: { ...O, name, description, createdById: dev!.id, members: { create: people.map((p) => ({ ...O, userId: p!.id })) } } });
  for (const [name, amount, days, payer, who, paid] of [["Design tool, yearly", 9600, -12, anika, [dev, rahul, meera, anika], 2], ["Team lunch", 3200, -5, dev, [sana, dev, rahul, meera, anika], 3], ["Test phones", 18500, -2, dev, [dev, rahul, meera], 1]] as const)
    await db.expense.create({ data: { ...O, name, amount, date: at(days), payerId: payer!.id, splits: { create: who.map((p, i) => ({ ...O, userId: p!.id, amountOwed: amount / who.length, isPaid: i < paid })) } } });
  for (const [name, can, edit] of [["Production", [dev, rahul], [dev]], ["Staging", [dev, rahul, meera], [dev, rahul]], ["Preview", [dev, rahul, meera, anika], [dev, rahul, meera]]] as const)
    await db.environment.create({ data: { ...O, name, projectId: project.id, createdById: sana!.id, allowedUsers: { connect: can.map((p) => ({ id: p!.id })) }, writeUsers: { connect: edit.map((p) => ({ id: p!.id })) }, variables: { create: ["APP_URL", "PAYMENTS_KEY", "MAIL_FROM"].map((key) => ({ ...O, key, value: encryptValue("example") })) } } });

  // Docs: a small tree, with a Google Doc and a spreadsheet beside the pages.
  const release = await db.notebook.findFirstOrThrow({ where: { title: "How we release" } });
  await db.notebook.update({ where: { id: release.id }, data: { icon: "🚀" } });
  const plan2 = await db.notebook.create({ data: { ...O, title: "Launch plan", icon: "🗺️", content: "<h1>Launch plan</h1><p>Who does what in launch week.</p>", projectId: project.id, createdById: dev!.id } });
  await db.notebook.update({ where: { id: (await db.notebook.findFirstOrThrow({ where: { title: "Checkout test plan" } })).id }, data: { parentId: plan2.id } });
  for (const [title, url, parentId] of [["Brand guidelines", "https://docs.google.com/document/d/1example/edit", null], ["Launch budget", "https://docs.google.com/spreadsheets/d/1example/edit", plan2.id]] as const) await db.notebook.create({ data: { ...O, kind: "LINK", title, url, parentId, projectId: project.id, createdById: anika!.id } });

  // Chat.
  const all = [sana, dev, rahul, meera, anika];
  const channel = async (name: string, topic: string | null, isDefault: boolean, kind: "PUBLIC" | "PRIVATE", x: object = {}) => db.channel.create({ data: { ...O, kind, name, topic, isDefault, createdById: dev!.id, members: { create: all.map((p) => ({ ...O, userId: p!.id, lastReadAt: at(1) })) }, ...x } });
  const general = (await db.channel.findFirst({ where: { isDefault: true } })) ?? (await channel("general", "Everyone at Brightside", true, "PUBLIC"));
  const site = await channel("website-relaunch", "The new storefront. Launch is in two weeks.", false, "PUBLIC", { projectId: project.id });
  await channel("clients", null, false, "PUBLIC");
  await channel("hiring", null, false, "PRIVATE");
  await db.channel.create({ data: { ...O, kind: "DM", dmKey: [rahul!.id, meera!.id].sort().join(":"), members: { create: [rahul, meera].map((p) => ({ ...O, userId: p!.id, lastReadAt: at(1) })) }, messages: { create: [{ ...O, authorId: meera!.id, body: "Can you test the new card form today?", createdAt: at(-0.1) }] } } });
  const say = (channelId: string, who: typeof dev, body: string, minutesAgo: number, x: object = {}) => db.message.create({ data: { ...O, channelId, authorId: who!.id, body, createdAt: new Date(now - minutesAgo * 6e4), ...x } });
  await say(general.id, sana, "Welcome to IFlow, everyone. Questions about work go in the project’s channel.", 2600);
  await say(site.id, anika, "New error states for the checkout are in the design file.", 95);
  const key = `WEB-${pay.number}`;
  const asked = await say(site.id, dev, `Thanks! @rahul can you add them to ${key}?`, 88, { replyCount: 2, lastReplyAt: new Date(now - 60 * 6e4) });
  await say(site.id, rahul, "On it. Cards first, then UPI.", 80, { parentId: asked.id });
  await say(site.id, dev, "Perfect.", 60, { parentId: asked.id });
  const good = await say(site.id, rahul, "Card errors now show *next to the field*. Ready for review this afternoon.", 34);
  for (const p of [dev, anika, meera]) await db.messageReaction.create({ data: { ...O, messageId: good.id, userId: p!.id, emoji: "🎉" } });
  await say(site.id, meera, "I’ll run the test cases on Safari and Android.", 21);

  // The audit log.
  const log: [string, object | null, string | null, number, typeof dev][] = [
    ["workspace.branding_changed", { name: "Brightside Studio" }, null, 9, sana], ["project.created", { name: "Website relaunch" }, null, 8.9, sana], ["member.role_changed", { from: "MEMBER", to: "MANAGER" }, dev!.id, 8, sana], ["board.created", { name: "Mobile app" }, null, 6, dev],
    ["environment.created", { name: "Production" }, null, 5, sana], ["expense.created", { name: "Test phones", amount: 18500 }, null, 2, dev], ["member.tools_changed", { off: ["github", "environments"], on: [] }, anika!.id, 1, sana], ["member.environment_access_changed", { name: "Production", level: "view" }, rahul!.id, 0.4, sana]];
  for (const [action, meta, person, days, who] of log) await db.auditLog.create({ data: { ...O, actorId: who!.id, action, meta: meta ?? undefined, targetType: person ? "User" : undefined, targetId: person ?? undefined, createdAt: at(-days) } });
  await db.organization.update({ where: { id: O.organizationId }, data: { memberToolsOff: ["reports", "environments"] } });
  await db.user.update({ where: { id: anika!.id }, data: { toolsOff: ["github"] } });
  console.log("more of the workspace is ready");
}
main().finally(() => db.$disconnect());
