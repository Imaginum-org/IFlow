/**
 * End-to-end check that one company can never see or change another's data,
 * run against a real database with the seeded demo companies.
 *
 *   pnpm db:seed && pnpm tsx scripts/db/verify-tenancy.ts
 *
 * Writes a few rows and removes them again. Refuses to run in production.
 */
import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { basePrisma } from "@/lib/db/base";
import { prismaFor, TenantScopeError } from "@/lib/prisma";
import { seedWorkspace } from "@/server/auth/workspace";

const A = process.argv[2] ?? "org_imaginum";
const B = process.argv[3] ?? "org_acme_demo";

let passed = 0;
async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    console.error(`  ✗ ${name}\n    ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}

async function rejects(p: Promise<unknown>, test: (e: unknown) => boolean, what: string) {
  try {
    await p;
  } catch (e) {
    assert.ok(test(e), `${what}: wrong error ${e instanceof Error ? e.message.slice(0, 160) : String(e)}`);
    return;
  }
  assert.fail(`${what}: expected an error`);
}

const isTenantError = (e: unknown) => e instanceof TenantScopeError;
const isNotFound = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025";
const isGuard = (e: unknown) => e instanceof Error && /tenant guard|foreign key/i.test(e.message);

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to run against production.");
  const a = prismaFor(A);
  const b = prismaFor(B);
  const [ticketA, ticketB, columnB, userB] = await Promise.all([
    basePrisma.ticket.findFirstOrThrow({ where: { organizationId: A } }),
    basePrisma.ticket.findFirstOrThrow({ where: { organizationId: B } }),
    basePrisma.column.findFirstOrThrow({ where: { organizationId: B } }),
    basePrisma.user.findFirstOrThrow({ where: { organizationId: B } }),
  ]);
  console.log(`Checking ${A} against ${B}`);

  await check("counts only its own rows", async () => {
    assert.equal(await a.ticket.count(), await basePrisma.ticket.count({ where: { organizationId: A } }));
    assert.equal(await b.user.count(), await basePrisma.user.count({ where: { organizationId: B } }));
  });

  await check("can't widen a filter to another company", async () => {
    assert.deepEqual(await a.ticket.findMany({ where: { organizationId: B } }), []);
    assert.deepEqual(await a.ticket.findMany({ where: { OR: [{ organizationId: B }, { id: ticketB.id }] } }), []);
  });

  await check("can't read another company's row by id", async () => {
    assert.equal(await a.ticket.findUnique({ where: { id: ticketB.id } }), null);
    assert.equal(await a.user.findFirst({ where: { username: userB.username } }), null);
  });

  await check("can't update or delete another company's row", async () => {
    await rejects(a.ticket.update({ where: { id: ticketB.id }, data: { title: "hijacked" } }), isNotFound, "update");
    await rejects(a.ticket.delete({ where: { id: ticketB.id } }), isNotFound, "delete");
    const many = await a.ticket.updateMany({ where: { id: ticketB.id }, data: { title: "hijacked" } });
    assert.equal(many.count, 0);
    assert.notEqual((await basePrisma.ticket.findUniqueOrThrow({ where: { id: ticketB.id } })).title, "hijacked");
  });

  await check("creates land in the signed-in company, whatever the input says", async () => {
    const t = await a.ticket.create({
      data: {
        organizationId: B, // ignored
        boardId: ticketA.boardId,
        columnId: ticketA.columnId,
        title: "tenancy check",
        department: ticketA.department,
        order: 999,
        createdById: ticketA.createdById,
      },
    });
    try {
      assert.equal((await basePrisma.ticket.findUniqueOrThrow({ where: { id: t.id } })).organizationId, A);
    } finally {
      await basePrisma.ticket.delete({ where: { id: t.id } });
    }
  });

  await check("the database refuses links to another company's rows", async () => {
    await rejects(
      a.ticket.create({
        data: { boardId: ticketA.boardId, columnId: columnB.id, title: "x", department: ticketA.department, order: 0, createdById: ticketA.createdById },
      }),
      isGuard,
      "column of B",
    );
    await rejects(a.ticket.update({ where: { id: ticketA.id }, data: { assigneeId: userB.id } }), isGuard, "assignee of B");
    await rejects(
      a.board.update({ where: { id: ticketA.boardId }, data: { members: { connect: { id: userB.id } } } }),
      (e) => isGuard(e) || isNotFound(e),
      "board access for user of B",
    );
  });

  await check("organization: own row only, plan and status can't be changed", async () => {
    const org = await a.organization.findFirstOrThrow();
    assert.equal(org.id, A);
    const before = org.plan;
    await a.organization.update({ where: { id: A }, data: { plan: "ENTERPRISE", name: org.name } });
    assert.equal((await basePrisma.organization.findUniqueOrThrow({ where: { id: A } })).plan, before);
    await rejects(a.organization.findMany(), isTenantError, "findMany");
    assert.equal(await a.organization.findUnique({ where: { id: B } }), null);
  });

  await check("platform tables and raw SQL are refused", async () => {
    await rejects(a.authToken.findMany(), isTenantError, "authToken");
    await rejects(a.salesLead.count(), isTenantError, "salesLead");
    await rejects(a.$queryRaw`SELECT 1`, isTenantError, "raw SQL");
  });

  await check("interactive $transaction stays scoped", async () => {
    const [byId, count] = await a.$transaction(async (tx) => [await tx.ticket.findUnique({ where: { id: ticketB.id } }), await tx.ticket.count()] as const);
    assert.equal(byId, null);
    assert.equal(count, await basePrisma.ticket.count({ where: { organizationId: A } }));
    const upd = await a.$transaction(async (tx) => tx.ticket.updateMany({ where: { id: ticketB.id }, data: { title: "hijacked" } }));
    assert.equal(upd.count, 0);
    await rejects(
      a.$transaction(async (tx) => tx.ticket.update({ where: { id: ticketA.id }, data: { assignee: { connect: { id: userB.id } } } })),
      (e) => isGuard(e) || isNotFound(e) || isTenantError(e),
      "nested connect to a user of B inside a transaction",
    );
    await rejects(
      a.$transaction(async (tx) => (tx as unknown as { $queryRawUnsafe(q: string): Promise<unknown> }).$queryRawUnsafe("SELECT 1")),
      (e) => isTenantError(e) || /not a function|raw sql/i.test(String(e)),
      "raw SQL inside a transaction",
    );
  });

  await check("batch $transaction stays scoped", async () => {
    const [rows, del] = await a.$transaction([
      a.ticket.findMany({ where: { boardId: ticketB.boardId } }),
      a.ticket.deleteMany({ where: { id: ticketB.id } }),
    ]);
    assert.deepEqual(rows, []);
    assert.equal(del.count, 0);
    assert.ok(await basePrisma.ticket.findUnique({ where: { id: ticketB.id } }), "B's ticket still exists");
  });

  await check("groupBy and aggregate see only the company's rows", async () => {
    const g = await a.ticket.groupBy({ by: ["organizationId"], _count: { _all: true } });
    assert.deepEqual(g.map((r) => r.organizationId), [A]);
    const agg = await a.ticket.aggregate({ _count: { id: true } });
    assert.equal(agg._count.id, await basePrisma.ticket.count({ where: { organizationId: A } }));
  });

  await check("include and relation filters can't reach another company", async () => {
    const boards = await a.board.findMany({
      include: { tickets: { select: { organizationId: true } }, members: { select: { organizationId: true } } },
    });
    assert.ok(boards.every((bd) => bd.organizationId === A && bd.tickets.every((t) => t.organizationId === A) && bd.members.every((m) => m.organizationId === A)));
    assert.deepEqual(await a.ticket.findMany({ where: { board: { organizationId: B } } }), []);
  });

  await check("parents, links and watchers can't point at another company (W2)", async () => {
    await rejects(a.ticket.update({ where: { id: ticketA.id }, data: { parentId: ticketB.id } }), isGuard, "parent of B");
    await rejects(a.ticketLink.create({ data: { type: "RELATES", fromId: ticketA.id, toId: ticketB.id } }), isGuard, "link to B's issue");
    await rejects(a.ticketWatcher.create({ data: { ticketId: ticketA.id, userId: userB.id } }), isGuard, "watcher from B");
    await rejects(a.ticketWatcher.create({ data: { ticketId: ticketB.id, userId: ticketA.createdById } }), isGuard, "watching B's issue");
    // Company B's scoped client never sees A's links or watchers.
    const own = await basePrisma.ticketWatcher.count({ where: { organizationId: A } });
    assert.ok(own > 0, "company A should have watchers (backfill or auto-watch)");
    assert.equal(await b.ticketWatcher.count({ where: { ticketId: ticketA.id } }), 0);
    assert.equal(await b.ticketLink.count({ where: { OR: [{ fromId: ticketA.id }, { toId: ticketA.id }] } }), 0);
  });

  await check("chat: channels, members, messages and reactions stay inside a company", async () => {
    const tag = `verify-${Date.now().toString(36)}`;
    const userA = ticketA.createdById;
    const chanB = await b.channel.create({ data: { kind: "PUBLIC", name: tag, createdById: userB.id } });
    const msgB = await b.message.create({ data: { channelId: chanB.id, authorId: userB.id, body: "B only" } });
    const chanA = await a.channel.create({ data: { kind: "PRIVATE", name: tag, createdById: userA } });
    try {
      // The same channel name in two companies is fine; each sees only its own.
      assert.equal(await a.channel.count({ where: { name: tag } }), 1);
      assert.equal(await a.channel.findUnique({ where: { id: chanB.id } }), null);
      assert.equal(await a.message.findUnique({ where: { id: msgB.id } }), null);
      assert.equal(await a.message.count({ where: { body: "B only" } }), 0);
      // The database refuses rows that point at another company's channel, person, message or issue.
      await rejects(a.channelMember.create({ data: { channelId: chanB.id, userId: userA } }), isGuard, "joining B's channel");
      await rejects(a.channelMember.create({ data: { channelId: chanA.id, userId: userB.id } }), isGuard, "adding B's person");
      await rejects(a.message.create({ data: { channelId: chanB.id, authorId: userA, body: "x" } }), isGuard, "posting in B's channel");
      await rejects(a.message.create({ data: { channelId: chanA.id, authorId: userA, parentId: msgB.id, body: "x" } }), isGuard, "replying to B's message");
      await rejects(a.message.create({ data: { channelId: chanA.id, authorId: userA, ticketId: ticketB.id, body: "x" } }), isGuard, "linking B's issue");
      await rejects(a.messageReaction.create({ data: { messageId: msgB.id, userId: userA, emoji: "👍" } }), isGuard, "reacting to B's message");
      await rejects(a.channel.update({ where: { id: chanA.id }, data: { projectId: (await basePrisma.project.findFirstOrThrow({ where: { organizationId: B } })).id } }), isGuard, "linking B's project");
      // Bad shapes are refused by the database itself.
      await rejects(a.channel.create({ data: { kind: "PUBLIC", name: "Has Spaces" } }), (e) => e instanceof Error && /Channel_shape/.test(e.message), "invalid channel name");
    } finally {
      await basePrisma.channel.deleteMany({ where: { id: { in: [chanA.id, chanB.id] } } });
    }
  });

  await check("company logos: each company reads and replaces only its own", async () => {
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    const before = await basePrisma.organizationLogo.findUnique({ where: { organizationId: B } });
    await b.organizationLogo.upsert({ where: { organizationId: B }, create: { contentType: "image/png", data: png }, update: { data: png, contentType: "image/png" } });
    try {
      assert.equal(await a.organizationLogo.findFirst({ where: { organizationId: B } }), null);
      assert.equal(await a.organizationLogo.count(), await basePrisma.organizationLogo.count({ where: { organizationId: A } }));
      await rejects(a.organizationLogo.update({ where: { organizationId: B }, data: { contentType: "image/png" } }), (e) => isNotFound(e) || isTenantError(e), "replacing B's logo");
      await rejects(basePrisma.organizationLogo.update({ where: { organizationId: B }, data: { contentType: "image/svg+xml" } }), (e) => e instanceof Error && /OrganizationLogo_type/.test(e.message), "an SVG logo");
    } finally {
      if (before) await basePrisma.organizationLogo.update({ where: { organizationId: B }, data: { data: before.data, contentType: before.contentType } });
      else await basePrisma.organizationLogo.delete({ where: { organizationId: B } });
    }
  });

  await check("board keys are per company: another company may use the same key", async () => {
    const [boardA, projectB] = await Promise.all([
      basePrisma.board.findFirstOrThrow({ where: { organizationId: A }, select: { key: true } }),
      basePrisma.project.findFirstOrThrow({ where: { organizationId: B }, select: { id: true } }),
    ]);
    const clash = await basePrisma.board.findFirst({ where: { organizationId: B, OR: [{ key: boardA.key }, { previousKeys: { has: boardA.key } }] } });
    const made = clash
      ? null
      : await basePrisma.board.create({
          data: { organizationId: B, projectId: projectB.id, name: "Verify same key", slug: `verify-key-${Date.now().toString(36)}`, department: "GENERAL", key: boardA.key },
        });
    try {
      assert.ok(clash || made?.key === boardA.key, "the same key in another company was refused");
      // The scoped client of company A never sees B's board with that key.
      assert.equal(await a.board.count({ where: { key: boardA.key } }), 1);
    } finally {
      if (made) await basePrisma.board.delete({ where: { id: made.id } });
    }
  });

  await check("a new workspace gets its starter content, and deleting it removes everything", async () => {
    const org = await basePrisma.organization.create({ data: { name: "Verify Co", slug: `verify-${Date.now().toString(36)}` } });
    try {
      const owner = await basePrisma.user.create({
        data: { organizationId: org.id, username: `verify${Date.now().toString(36)}`, displayName: "Verify Owner", passwordHash: "x", role: "ADMIN", department: "GENERAL" },
      });
      await basePrisma.$transaction((tx) => seedWorkspace(tx, org.id, owner.id));
      const v = prismaFor(org.id);
      assert.equal(await v.project.count(), 1);
      assert.equal(await v.column.count({ where: { category: "DONE" } }), 1);
      assert.equal(await v.ticket.count(), 3);
      assert.equal(await v.label.count(), 3);
      // M1: the first board's key comes from the company name; its starters are VC-1..3.
      const board = await v.board.findFirstOrThrow({ select: { key: true, ticketCounter: true } });
      assert.equal(board.key, "VC");
      assert.equal(board.ticketCounter, 3);
      const numbers = (await v.ticket.findMany({ select: { number: true }, orderBy: { number: "asc" } })).map((t) => t.number);
      assert.deepEqual(numbers, [1, 2, 3]);
    } finally {
      await basePrisma.organization.delete({ where: { id: org.id } });
    }
    assert.equal(await basePrisma.user.count({ where: { organizationId: org.id } }), 0);
    assert.equal(await basePrisma.ticket.count({ where: { organizationId: org.id } }), 0);
  });

  console.log(process.exitCode ? "\nTENANCY CHECK FAILED" : `\nAll ${passed} tenancy checks passed`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => basePrisma.$disconnect());
