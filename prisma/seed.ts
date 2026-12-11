/**
 * Local development data: two companies, so multi-tenancy is visible from day one.
 *
 *   pnpm db:seed
 *
 * Safe to re-run: existing rows are kept (passwords are never reset). Refuses
 * to run against production unless SEED_ALLOW_PRODUCTION=1.
 */
import { PrismaClient, type ColumnCategory, type Department, type Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const BCRYPT_COST = 12;
const TEMP_PASSWORD = "iflow123";

const DEFAULT_COLUMNS: { name: string; order: number; category: ColumnCategory }[] = [
  { name: "Backlog", order: 0, category: "BACKLOG" },
  { name: "To Do", order: 1, category: "TODO" },
  { name: "In Progress", order: 2, category: "IN_PROGRESS" },
  { name: "In Review", order: 3, category: "IN_REVIEW" },
  { name: "Done", order: 4, category: "DONE" },
];

type SeedUser = { username: string; displayName: string; role: Role; department: Department; avatarColor: string; email?: string };
type SeedOrg = {
  id: string;
  name: string;
  slug: string;
  plan: "TEAM" | "BUSINESS";
  project: { name: string; slug: string; description: string };
  users: SeedUser[];
  boards: { name: string; slug: string; department: Department; assignees: string[] }[];
};

const ORGS: SeedOrg[] = [
  {
    // Same id the multi-tenant migration gives the original workspace.
    id: "org_imaginum",
    name: "Imaginum",
    slug: "imaginum",
    plan: "BUSINESS",
    project: { name: "Unideals", slug: "unideals", description: "Main workflow tracking for Unideals platform" },
    users: [
      { username: "admin", displayName: "Imaginum Admin", role: "ADMIN", department: "GENERAL", avatarColor: "#5B5FEF" },
      { username: "sarthak", displayName: "Sarthak Krishak", role: "MEMBER", department: "DEV", avatarColor: "#4B4FE0" },
      { username: "kamal", displayName: "Kamal Sinha", role: "MEMBER", department: "DEV", avatarColor: "#7C85F5" },
      { username: "aditya", displayName: "Aditya Narayan", role: "MEMBER", department: "DEV", avatarColor: "#9B59B6" },
      { username: "anurag", displayName: "Anurag Adarsh", role: "MEMBER", department: "DESIGN", avatarColor: "#EC6A52" },
    ],
    boards: [
      { name: "Dev Board", slug: "dev-board", department: "DEV", assignees: ["sarthak", "kamal", "aditya"] },
      { name: "Design Board", slug: "design-board", department: "DESIGN", assignees: ["anurag"] },
    ],
  },
  {
    id: "org_acme_demo",
    name: "Acme Demo",
    slug: "acme-demo",
    plan: "TEAM",
    project: { name: "Website relaunch", slug: "website-relaunch", description: "A second company, to check that data stays separate" },
    users: [
      { username: "acme.admin", displayName: "Acme Admin", role: "ADMIN", department: "GENERAL", avatarColor: "#1EAE7C", email: "admin@acme.test" },
      { username: "acme.dev", displayName: "Riya Dev", role: "MEMBER", department: "DEV", avatarColor: "#D9713C", email: "riya@acme.test" },
    ],
    boards: [{ name: "Engineering", slug: "engineering", department: "DEV", assignees: ["acme.dev"] }],
  },
];

const LABELS = [
  { name: "Bug", color: "#D1495B" },
  { name: "Feature", color: "#5B5FEF" },
  { name: "Urgent", color: "#D9713C" },
  { name: "Content", color: "#1EAE7C" },
  { name: "Design", color: "#9B59B6" },
];

const day = 24 * 60 * 60 * 1000;

async function seedOrg(org: SeedOrg, hash: string) {
  const organizationId = org.id;
  await prisma.organization.upsert({
    where: { id: organizationId },
    update: {},
    create: { id: organizationId, name: org.name, slug: org.slug, plan: org.plan, status: "ACTIVE" },
  });
  console.log(`\n🏢 ${org.name}`);

  const project = await prisma.project.upsert({
    where: { organizationId_slug: { organizationId, slug: org.project.slug } },
    update: {},
    create: { organizationId, ...org.project },
  });

  const users: Record<string, { id: string }> = {};
  for (const u of org.users) {
    const existing = await prisma.user.findUnique({ where: { username: u.username }, select: { id: true, organizationId: true } });
    if (existing && existing.organizationId !== organizationId) {
      throw new Error(`Username "${u.username}" already belongs to another organization; rename it in the seed.`);
    }
    users[u.username] = await prisma.user.upsert({
      where: { username: u.username },
      update: {}, // never reset a real password on re-seed
      create: {
        organizationId,
        username: u.username,
        email: u.email,
        emailVerifiedAt: u.email ? new Date() : null,
        passwordHash: hash,
        displayName: u.displayName,
        role: u.role,
        department: u.department,
        avatarColor: u.avatarColor,
        mustChangePassword: true,
      },
      select: { id: true },
    });
  }
  console.log(`  ✓ ${org.users.length} users`);

  const labels: Record<string, { id: string }> = {};
  for (const l of LABELS) {
    labels[l.name] = await prisma.label.upsert({
      where: { organizationId_name: { organizationId, name: l.name } },
      update: {},
      create: { organizationId, ...l },
      select: { id: true },
    });
  }

  const adminId = users[org.users[0]!.username]!.id;
  const everyone = Object.values(users).map((u) => ({ id: u.id }));
  const now = Date.now();

  for (const b of org.boards) {
    const board = await prisma.board.upsert({
      where: { organizationId_slug: { organizationId, slug: b.slug } },
      update: {},
      create: {
        organizationId,
        name: b.name,
        slug: b.slug,
        department: b.department,
        projectId: project.id,
        columns: { create: DEFAULT_COLUMNS.map((c) => ({ ...c, organizationId })) },
        members: { connect: everyone },
      },
      include: { columns: true },
    });
    const col = (category: ColumnCategory) => board.columns.find((c) => c.category === category) ?? board.columns[0]!;
    const assignee = (i: number) => users[b.assignees[i % b.assignees.length]!]!.id;

    const tickets = [
      { title: `Set up ${b.name} workflow`, category: "BACKLOG" as const, priority: "MEDIUM" as const, assigneeId: null, completedAt: null, dueDate: null, labels: [] },
      { title: `First ${b.name} milestone`, category: "TODO" as const, priority: "HIGH" as const, assigneeId: assignee(0), completedAt: null, dueDate: new Date(now + 3 * day), labels: [] },
      { title: `Review ${b.name} deliverables`, category: "IN_PROGRESS" as const, priority: "HIGH" as const, assigneeId: assignee(1), completedAt: null, dueDate: new Date(now + day), labels: ["Feature"] },
      { title: `Complete initial ${b.name} sprint`, category: "DONE" as const, priority: "MEDIUM" as const, assigneeId: assignee(2), completedAt: new Date(now - 5 * day), dueDate: new Date(now - 4 * day), labels: ["Bug"] },
      { title: "Late task example", category: "DONE" as const, priority: "MEDIUM" as const, assigneeId: assignee(0), completedAt: new Date(now - day), dueDate: new Date(now - 3 * day), labels: ["Feature"] },
    ];

    let created = 0;
    for (const [i, t] of tickets.entries()) {
      const exists = await prisma.ticket.findFirst({ where: { organizationId, boardId: board.id, title: t.title }, select: { id: true } });
      if (exists) continue;
      const column = col(t.category);
      const ticket = await prisma.ticket.create({
        data: {
          organizationId,
          boardId: board.id,
          columnId: column.id,
          title: t.title,
          priority: t.priority,
          department: b.department,
          order: i,
          assigneeId: t.assigneeId,
          createdById: adminId,
          // Same moment as the CREATED activity below, and before any completedAt above
          // (default now() would put "finished" days before "created").
          createdAt: new Date(now - 10 * day),
          completedAt: t.completedAt,
          dueDate: t.dueDate,
          labels: { connect: t.labels.map((n) => ({ id: labels[n]!.id })) },
        },
      });
      await prisma.activityLog.create({
        data: { organizationId, ticketId: ticket.id, userId: adminId, action: "CREATED", createdAt: new Date(now - 10 * day) },
      });
      if (t.category === "IN_PROGRESS" || t.category === "DONE") {
        await prisma.activityLog.create({
          data: {
            organizationId,
            ticketId: ticket.id,
            userId: t.assigneeId ?? adminId,
            action: "MOVED",
            fromValue: "To Do",
            toValue: column.name,
            createdAt: new Date(now - 7 * day),
          },
        });
      }
      created++;
    }
    console.log(`  ✓ Board ${b.name} (${created} new tickets)`);
  }
}

async function main() {
  if (process.env.NODE_ENV === "production" && process.env.SEED_ALLOW_PRODUCTION !== "1") {
    throw new Error("Refusing to seed a production database. Set SEED_ALLOW_PRODUCTION=1 if you really mean it.");
  }
  console.log("🌱 Seeding development data...");
  const hash = await bcrypt.hash(TEMP_PASSWORD, BCRYPT_COST);
  for (const org of ORGS) await seedOrg(org, hash);

  console.log("\n✅ Seeding complete. New accounts use the temporary password defined in prisma/seed.ts");
  console.log("   and must change it at first sign-in.");
  for (const org of ORGS) console.log(`   ${org.name}: ${org.users.map((u) => u.username).join(", ")}`);
  console.log("\n   Make someone IFlow staff (platform console): pnpm tsx scripts/make-platform-admin.ts <username>");
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
