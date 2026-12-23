/** Fictional workspace for the website clips. Wipes its database first, so it only runs on the local demo one. */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { encryptValue } from "@/lib/encryption";
if (!process.env.DATABASE_URL?.includes("127.0.0.1:55439/iflow_demo")) throw new Error("demo database only");
const db = new PrismaClient();
const org = "org_brightside", D = 864e5, now = Date.now(), at = (d: number) => new Date(now + d * D);
const O = { organizationId: org };
async function main() {
  await db.$executeRawUnsafe(`DO $$ DECLARE r record; BEGIN FOR r IN SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename<>'_prisma_migrations' LOOP EXECUTE 'TRUNCATE TABLE "'||r.tablename||'" CASCADE'; END LOOP; END $$`);
  await db.organization.create({ data: { id: org, name: "Brightside Studio", slug: "brightside", plan: "BUSINESS", status: "ACTIVE", brandColor: "#0F766E" } });
  const hash = await bcrypt.hash("demo-pass-1234", 10);
  const mk = (username: string, displayName: string, role: any, department: any, avatarColor: string) =>
    db.user.create({ data: { ...O, username, displayName, role, department, avatarColor, email: `${username}@brightside.test`, emailVerifiedAt: new Date(), passwordHash: hash, mustChangePassword: false, lastSeenAt: new Date() } });
  const owner = await mk("sana", "Sana Iyer", "ADMIN", "GENERAL", "#D9713C");
  const dev = await mk("dev", "Dev Varma", "MANAGER", "DEV", "#9B59B6");
  const rahul = await mk("rahul", "Rahul Sharma", "MEMBER", "DEV", "#0B6A80");
  const meera = await mk("meera", "Meera Joshi", "MEMBER", "DEV", "#1EAE7C");
  const anika = await mk("anika", "Anika Kapoor", "MEMBER", "DESIGN", "#EC6A52");
  const all = [owner, dev, rahul, meera, anika];
  const project = await db.project.create({ data: { ...O, name: "Website relaunch", slug: "website-relaunch", description: "The new storefront, page by page" } });
  const L: any = {};
  for (const [name, color] of [["Bug", "#D1495B"], ["Feature", "#0B6A80"], ["Content", "#1EAE7C"], ["Design", "#9B59B6"]]) L[name] = await db.label.create({ data: { ...O, name, color } });
  const board = await db.board.create({ data: { ...O, name: "Engineering", slug: "engineering", key: "WEB", department: "DEV", projectId: project.id, members: { connect: all.map((u) => ({ id: u.id })) },
    columns: { create: [["To Do", "TODO"], ["In Progress", "IN_PROGRESS"], ["In Review", "IN_REVIEW"], ["Shipped", "DONE"]].map(([name, category], order) => ({ ...O, name, order, category: category as any, wipLimit: order === 1 ? 4 : null })) } }, include: { columns: true } });
  const col = (n: string) => board.columns.find((c) => c.name === n)!.id;
  const T: any = {};
  let order = 0;
  const tk = async (column: string, title: string, type: any, priority: any, label: string, who: any, due: number | null, extra: any = {}) => {
    T[title] = await db.ticket.create({ data: { ...O, boardId: board.id, columnId: col(column), title, type, priority, department: "DEV", order: order++, rank: order, assigneeId: who.id, createdById: dev.id, dueDate: due === null ? null : at(due), createdAt: at(-9), completedAt: column === "Shipped" ? at(-1) : null, labels: { connect: [{ id: L[label].id }] }, ...extra } });
    await db.activityLog.create({ data: { ...O, ticketId: T[title].id, userId: dev.id, action: "CREATED", createdAt: at(-9) } });
  };
  await tk("To Do", "Pricing page copy", "TASK", "MEDIUM", "Content", anika, 5);
  await tk("To Do", "Invite flow emails", "STORY", "MEDIUM", "Feature", dev, 6);
  await tk("To Do", "Order history empty state", "TASK", "LOW", "Design", anika, 9);
  await tk("In Progress", "Checkout: payment step", "STORY", "HIGH", "Feature", rahul, 2, { description: "Card, UPI and saved methods on one screen. Errors show next to the field, never in a pop-up." });
  await tk("In Progress", "Fix Safari date picker", "BUG", "HIGH", "Bug", rahul, 2);
  await tk("In Progress", "Coupon field states", "TASK", "MEDIUM", "Design", anika, 3);
  await tk("In Review", "Onboarding checklist", "STORY", "MEDIUM", "Design", dev, 1);
  await tk("Shipped", "Team wiki templates", "TASK", "MEDIUM", "Content", rahul, null);
  await tk("Shipped", "Audit log export", "STORY", "MEDIUM", "Feature", meera, null);
  await db.comment.create({ data: { ...O, ticketId: T["Checkout: payment step"].id, authorId: anika.id, body: "New error states are in the design file.", createdAt: new Date(now - 3 * 36e5) } });
  // Page Tracker
  const P: any = {};
  for (const [name, i] of [["Home", 0], ["Pricing", 1], ["Checkout: payment step", 2], ["Account settings", 3], ["Order history", 4]] as [string, number][]) {
    P[name] = await db.trackerPage.create({ data: { ...O, projectId: project.id, name, priority: i === 2 ? "HIGH" : "MEDIUM", ownerId: dev.id, createdById: dev.id, targetDate: at(3 + i), createdAt: at(-20 + i), description: i === 2 ? "Where people pay. Card, UPI and saved methods." : null } });
    const st: any = [["DONE", "DONE", "DONE"], ["DONE", "DONE", "DONE"], ["DONE", "READY_FOR_REVIEW", "IN_PROGRESS"], ["DONE", "IN_PROGRESS", "NOT_STARTED"], ["IN_PROGRESS", "NOT_STARTED", "NOT_STARTED"]][i];
    const titles = ["Design the screens", "Build the page", "Run the test cases"];
    for (const [k, ws] of (["DESIGN", "DEVELOPMENT", "TESTING"] as const).entries()) {
      const [a, r] = [[anika, dev], [rahul, dev], [meera, dev]][k]!;
      const w = await db.workItem.create({ data: { ...O, pageId: P[name].id, workstream: ws, title: `${name.split(":")[0]}: ${titles[k]!.toLowerCase()}`, status: st[k], priority: "MEDIUM", assigneeId: a!.id, reviewerId: r!.id, dueDate: at(1 + k + i), createdById: dev.id, createdAt: at(-15), completedAt: st[k] === "DONE" ? at(-3) : null, acceptanceCriteria: "Matches the design on phone and desktop.\nEvery error is shown next to its field.", evidence: ws === "DESIGN" ? undefined : [{ label: "Preview", url: "https://preview.brightside.test/checkout" }] } });
      if (st[k] === "READY_FOR_REVIEW" || st[k] === "DONE") {
        const done = st[k] === "DONE";
        const s = await db.workItemSubmission.create({ data: { ...O, workItemId: w.id, submissionNumber: 1, submittedById: a!.id, summary: ws === "DEVELOPMENT" ? "Card, UPI and saved methods all work. Error states match the design." : "Ready for a look.", evidence: [{ label: "Preview", url: "https://preview.brightside.test/checkout" }], status: done ? "APPROVED" : "PENDING", submittedAt: at(done ? -4 : -0.03) } });
        await db.workItem.update({ where: { id: w.id }, data: { currentSubmissionId: s.id } });
        if (done) await db.workItemReview.create({ data: { ...O, workItemId: w.id, submissionId: s.id, reviewerId: r!.id, decision: "APPROVED", comment: "Looks right.", reviewedAt: at(-3) } });
      }
      if (ws === "TESTING" && i <= 2) for (const [q, t] of ["Pay with a saved card", "Pay with UPI", "Declined card shows the error by the field", "Coupon changes the total", "Back button keeps the basket", "Receipt email arrives"].entries())
        await db.testCase.create({ data: { ...O, workItemId: w.id, title: t, order: q, result: i < 2 || q < 4 ? "PASS" : "NOT_RUN", testedById: i < 2 || q < 4 ? meera.id : null, testedAt: i < 2 || q < 4 ? at(-0.1) : null } });
    }
  }
  // Meetings
  const day = new Date(now + 5.5 * 36e5); day.setUTCDate(day.getUTCDate() + 1);
  const d0 = day.toISOString().slice(0, 10), wd = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"][day.getUTCDay()]!;
  const mt = async (title: string, date: string, time: string, dur: number, rec: any, code: string, who: any[]) => {
    const startUtc = new Date(`${date}T${time}:00+05:30`);
    await db.meeting.create({ data: { ...O, projectId: project.id, title, startLocal: `${date}T${time}`, timezone: "Asia/Kolkata", durationMin: dur, startUtc, ...rec, meetUrl: `https://meet.google.com/${code}`, googleEventId: `evt${code.replace(/-/g, "")}`, calendarId: "primary", syncStatus: "SYNCED", lastSyncedAt: new Date(), createdById: dev.id, createdAt: at(-30), attendees: { create: who.map((u) => ({ ...O, userId: u.id, email: u.email!, displayName: u.displayName })) } } });
  };
  const plus = (n: number) => new Date(day.getTime() + n * D).toISOString().slice(0, 10);
  await mt("Weekly planning", d0, "10:00", 30, { kind: "RECURRING", freq: "WEEKLY", interval: 1, byWeekday: [wd], endType: "NEVER", rrule: `RRULE:FREQ=WEEKLY;BYDAY=${wd}` }, "pln-weky-abc", [dev, rahul, meera, anika]);
  await mt("Checkout design review", d0, "15:30", 45, { kind: "ONE_TIME", byWeekday: [] }, "dsg-revw-abc", [anika, rahul, dev]);
  await mt("Release go / no-go", plus(1), "11:00", 20, { kind: "ONE_TIME", byWeekday: [] }, "rel-gogo-abc", [dev, meera, rahul]);
  await db.googleConnection.create({ data: { ...O, email: "team@brightside.test", calendarName: "Brightside team", refreshTokenEnc: encryptValue("demo"), scope: "https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/meetings.space.readonly", connectedById: owner.id } });
  // Wiki
  for (const [title, content] of [["How we release", "<h1>How we release</h1><p>We ship on Thursdays. Anything not approved in Page Tracker by Wednesday evening waits for the next release.</p><h2>Release checklist</h2><ol><li><p>Freeze the release branch on Wednesday</p></li><li><p>Run the checkout test cases in Page Tracker</p></li></ol>"], ["Checkout test plan", "<p>Cards, UPI, coupons.</p>"], ["API conventions", "<p>Names, errors, paging.</p>"], ["Onboarding", "<p>Your first week.</p>"]])
    await db.notebook.create({ data: { ...O, title: title!, content: content!, projectId: project.id, createdById: anika.id } });
  console.log("seeded", await db.ticket.count(), "tickets", project.id);
}
main().finally(() => db.$disconnect());
