/**
 * Database checks for moving issues between boards (trigger ticket_board_move, TicketKeyAlias)
 * and for deleting a workspace for good (src/server/platform/purge.ts), on a throwaway
 * workspace. Run against a local or rehearsal database, never production:
 *
 *   pnpm tsx scripts/qa/moves-and-purge.ts
 */
import assert from "node:assert/strict";
import { basePrisma } from "@/lib/db/base";
import { prismaFor } from "@/lib/prisma";
import { seedWorkspace } from "@/server/auth/workspace";
import { issueKeyWhere, bestKeyMatch, KEY_MATCH_SELECT } from "@/lib/board/key-lookup";
import { parseIssueKey } from "@/lib/board/keys";
import { deletionOrder, purgeWorkspace } from "@/server/platform/purge";

if (process.env.NODE_ENV === "production" || /neon\.tech/.test(process.env.DATABASE_URL ?? "")) {
  console.error("Refusing to run against a hosted database.");
  process.exit(1);
}

let passed = 0;
async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    console.error(`  ✗ ${name}\n    ${e instanceof Error ? e.stack?.split("\n").slice(0, 3).join("\n    ") : String(e)}`);
    process.exitCode = 1;
  }
}

async function main() {
  // A run that crashed half-way may have left its workspace behind.
  for (const old of await basePrisma.organization.findMany({ where: { slug: { startsWith: "moves-" }, name: "Moves Co" }, select: { id: true } })) {
    await basePrisma.organization.update({ where: { id: old.id }, data: { status: "CLOSED", deletionScheduledAt: new Date(0) } });
    await purgeWorkspace(old.id, { deletedById: null });
    await basePrisma.deletedWorkspace.deleteMany({ where: { id: old.id } });
  }
  const tag = Date.now().toString(36);
  const org = await basePrisma.organization.create({ data: { name: "Moves Co", slug: `moves-${tag}` } });
  const owner = await basePrisma.user.create({
    data: { organizationId: org.id, username: `moves${tag}`, displayName: "Moves Owner", passwordHash: "x", role: "ADMIN", department: "GENERAL" },
  });
  await basePrisma.$transaction((tx) => seedWorkspace(tx, org.id, owner.id));
  const db = prismaFor(org.id);
  const otherTickets = await basePrisma.ticket.count({ where: { organizationId: { not: org.id } } });

  const b1 = await db.board.findFirstOrThrow({ select: { id: true, key: true, projectId: true, ticketCounter: true } });
  const b2 = await db.board.create({
    data: {
      name: "Second",
      slug: `second-${tag}`,
      key: "SEC",
      department: "GENERAL",
      projectId: b1.projectId,
      columns: { create: [{ name: "To Do", order: 0, category: "TODO" }, { name: "Done", order: 1, category: "DONE" }] },
    },
    select: { id: true, key: true, columns: { select: { id: true, category: true } } },
  });
  const t = await db.ticket.findFirstOrThrow({ where: { boardId: b1.id, number: 1 }, select: { id: true } });
  const find = async (key: string) => {
    const p = parseIssueKey(key)!;
    const rows = await db.ticket.findMany({ where: issueKeyWhere(p), select: { id: true, ...KEY_MATCH_SELECT } });
    return bestKeyMatch(rows, p)?.id ?? null;
  };

  await check("moving an issue gives it the new board's next number and keeps the old key", async () => {
    const todo = b2.columns.find((c) => c.category === "TODO")!;
    const moved = await db.ticket.update({ where: { id: t.id }, data: { boardId: b2.id, columnId: todo.id }, select: { number: true, rank: true } });
    assert.equal(moved.number, 1);
    assert.equal((await db.board.findUniqueOrThrow({ where: { id: b2.id }, select: { ticketCounter: true } })).ticketCounter, 1);
    const alias = await db.ticketKeyAlias.findMany({ where: { ticketId: t.id }, select: { boardId: true, number: true } });
    assert.deepEqual(alias, [{ boardId: b1.id, number: 1 }]);
    assert.equal(await find(`${b1.key}-1`), t.id, "old key");
    assert.equal(await find(`SEC-1`), t.id, "new key");
  });

  await check("the old board never reuses the number", async () => {
    const col = await db.column.findFirstOrThrow({ where: { boardId: b1.id }, select: { id: true } });
    const n = await db.ticket.create({
      data: { boardId: b1.id, columnId: col.id, title: "after move", department: "GENERAL", order: 99, createdById: owner.id },
      select: { number: true },
    });
    assert.equal(n.number, b1.ticketCounter + 1);
  });

  await check("moving back gives a fresh number; every key it had still opens it", async () => {
    const col = await db.column.findFirstOrThrow({ where: { boardId: b1.id }, select: { id: true } });
    const back = await db.ticket.update({ where: { id: t.id }, data: { boardId: b1.id, columnId: col.id }, select: { number: true } });
    assert.equal(back.number, b1.ticketCounter + 2);
    assert.equal(await find(`${b1.key}-1`), t.id);
    assert.equal(await find(`SEC-1`), t.id);
    assert.equal(await find(`${b1.key}-${back.number}`), t.id);
    assert.equal(await db.ticketKeyAlias.count({ where: { ticketId: t.id } }), 2);
  });

  await check("a workspace that isn't scheduled for deletion can't be purged", async () => {
    await assert.rejects(purgeWorkspace(org.id, { deletedById: null }), /isn't scheduled/);
  });

  // Fill in the kinds of rows a real workspace has, including GitHub links and an actor-less activity.
  const inst = await db.githubInstallation.create({ data: { installationId: `9${Date.now()}`.slice(0, 12), accountLogin: "moves-co", accountType: "Organization", connectedById: owner.id } });
  const item = await db.githubItem.create({
    data: { installationId: inst.id, kind: "PULL_REQUEST", repo: "moves-co/app", ref: "7", title: "SEC-1 fix", url: "https://github.com/moves-co/app/pull/7", state: "OPEN", happenedAt: new Date() },
  });
  await db.githubItemIssue.create({ data: { itemId: item.id, ticketId: t.id } });
  await db.comment.create({ data: { ticketId: t.id, authorId: owner.id, body: "hello" } });
  await db.activityLog.create({ data: { ticketId: t.id, userId: null, via: "github", action: "MOVED" } });
  await db.auditLog.create({ data: { actorId: owner.id, action: "board.created" } });
  await basePrisma.organization.update({ where: { id: org.id }, data: { status: "CLOSED", deletionScheduledAt: new Date(Date.now() - 1000), statusBeforeDeletion: "ACTIVE" } });
  await basePrisma.auditLog.create({ data: { organizationId: org.id, actorId: null, action: "workspace.deletion_scheduled", meta: { staffUserId: "staff_x" } } });

  await check("purging deletes every company row, keeps a record, and leaves other companies alone", async () => {
    const { counts } = await purgeWorkspace(org.id, { deletedById: null });
    assert.equal(counts.boards, 2);
    assert.equal(await basePrisma.organization.count({ where: { id: org.id } }), 0);
    for (const table of deletionOrder()) {
      const [{ n }] = await basePrisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM "${table}" WHERE "organizationId" = $1`, org.id);
      assert.equal(Number(n), 0, table);
    }
    const rec = await basePrisma.deletedWorkspace.findUniqueOrThrow({ where: { id: org.id } });
    assert.equal(rec.slug, `moves-${tag}`);
    assert.equal(rec.scheduledById, "staff_x");
    assert.equal(await basePrisma.ticket.count({ where: { organizationId: { not: org.id } } }), otherTickets);
    await basePrisma.deletedWorkspace.delete({ where: { id: org.id } });
  });

  console.log(process.exitCode ? "\nCHECKS FAILED" : `\nAll ${passed} move and purge checks passed`);
  if (process.exitCode) {
    // Leave nothing behind when a check failed half-way.
    await basePrisma.organization.update({ where: { id: org.id }, data: { status: "CLOSED", deletionScheduledAt: new Date(0) } }).catch(() => undefined);
    await purgeWorkspace(org.id, { deletedById: null }).catch(() => undefined);
    await basePrisma.deletedWorkspace.deleteMany({ where: { id: org.id } });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => basePrisma.$disconnect());
