/**
 * One-time board-access backfill, needed before (or right after) deploying
 * server-side board access enforcement.
 *
 * Until v1, board access lists were not enforced, so some boards (created via
 * "New project") and some people (added by username) have no access rows.
 * This script reports, per company, who would lose access to which boards and
 * grants what is needed so nobody is locked out of boards they use.
 *
 *   pnpm tsx scripts/db/backfill-board-access.ts                  # dry run (default): report only
 *   pnpm tsx scripts/db/backfill-board-access.ts --org=<slug>     # one company
 *   pnpm tsx scripts/db/backfill-board-access.ts --mode=all       # plan = exactly today's visibility
 *   pnpm tsx scripts/db/backfill-board-access.ts --apply          # write the "safe" plan
 *
 * Modes (see src/lib/authz/board-access-backfill.ts):
 *   safe (default)  open never-curated boards to everyone, give people with no
 *                   board every board, and keep access to boards people used;
 *                   deliberate restrictions are kept and listed for review.
 *   all             grant every board to every active non-admin (no restriction survives).
 *
 * Only ADDS access rows (never removes). Running it against production needs
 * the owner's approval; take a backup or a Neon branch first.
 */
import { basePrisma } from "@/lib/db/base";
import { describeDbTarget } from "@/lib/db/target";
import { prismaFor } from "@/lib/prisma";
import { planBoardAccessBackfill, type BackfillMode } from "@/lib/authz/board-access-backfill";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const mode: BackfillMode = args.includes("--mode=all") ? "all" : "safe";
const orgSlug = args.find((a) => a.startsWith("--org="))?.slice("--org=".length);

async function usageFor(db: ReturnType<typeof prismaFor>): Promise<Map<string, Set<string>>> {
  const usage = new Map<string, Set<string>>();
  const add = (userId: string | null | undefined, boardId: string) => {
    if (!userId) return;
    let s = usage.get(userId);
    if (!s) usage.set(userId, (s = new Set()));
    s.add(boardId);
  };
  const [tickets, extra, comments, activity] = await Promise.all([
    db.ticket.findMany({ select: { boardId: true, createdById: true, assigneeId: true } }),
    db.ticketAssignee.findMany({ select: { userId: true, ticket: { select: { boardId: true } } } }),
    db.comment.findMany({ distinct: ["authorId", "ticketId"], select: { authorId: true, ticket: { select: { boardId: true } } } }),
    db.activityLog.findMany({ distinct: ["userId", "ticketId"], select: { userId: true, ticket: { select: { boardId: true } } } }),
  ]);
  for (const t of tickets) {
    add(t.createdById, t.boardId);
    add(t.assigneeId, t.boardId);
  }
  for (const r of extra) add(r.userId, r.ticket.boardId);
  for (const r of comments) add(r.authorId, r.ticket.boardId);
  for (const r of activity) add(r.userId, r.ticket.boardId);
  return usage;
}

async function main() {
  // First line: which database this run touches (host/db only, never credentials).
  const target = describeDbTarget(process.env.DATABASE_URL);
  console.log(`Target DB: ${target}`);
  if (apply) console.log(`WRITING to ${target}`);
  const orgs = await basePrisma.organization.findMany({
    where: orgSlug ? { slug: orgSlug } : {},
    select: { id: true, slug: true, name: true },
    orderBy: { createdAt: "asc" },
  });
  if (orgSlug && orgs.length === 0) throw new Error(`No organization with slug "${orgSlug}"`);
  console.log(`Board-access backfill: mode=${mode}, ${apply ? "APPLY (writes access rows)" : "dry run (no writes)"}\n`);

  let totalGrants = 0;
  for (const org of orgs) {
    const db = prismaFor(org.id);
    const [users, boards, usage] = await Promise.all([
      db.user.findMany({ select: { id: true, role: true, isActive: true, displayName: true } }),
      db.board.findMany({ select: { id: true, name: true, members: { select: { id: true } } } }),
      usageFor(db),
    ]);
    const plan = planBoardAccessBackfill({
      users,
      boards: boards.map((b) => ({ id: b.id, memberIds: b.members.map((m) => m.id) })),
      usage,
      mode,
    });
    const nameOf = new Map(users.map((u) => [u.id, u.displayName]));
    const boardName = new Map(boards.map((b) => [b.id, b.name]));
    const byReason = plan.grants.reduce<Record<string, number>>((acc, g) => ((acc[g.reason] = (acc[g.reason] ?? 0) + 1), acc), {});

    console.log(`■ ${org.name} (${org.slug})`);
    console.log(`  people subject to access lists: ${plan.usersChecked}, boards: ${plan.boards}`);
    console.log(`  (board, person) pairs that would be LOST without backfill: ${plan.wouldLose}`);
    console.log(`  grants in this plan: ${plan.grants.length} ${JSON.stringify(byReason)}`);
    if (plan.stillDenied.size) {
      console.log(`  still denied after this plan (deliberate restrictions; review with the company admin):`);
      for (const [userId, boardIds] of plan.stillDenied) {
        console.log(`    - ${nameOf.get(userId) ?? userId}: ${boardIds.map((id) => boardName.get(id) ?? id).join(", ")}`);
      }
    }

    if (apply && plan.grants.length) {
      const byBoard = new Map<string, string[]>();
      for (const g of plan.grants) byBoard.set(g.boardId, [...(byBoard.get(g.boardId) ?? []), g.userId]);
      await db.$transaction(
        [...byBoard].map(([boardId, userIds]) =>
          db.board.update({ where: { id: boardId }, data: { members: { connect: userIds.map((id) => ({ id })) } } }),
        ),
      );
      console.log(`  ✓ granted ${plan.grants.length} access rows`);
    }
    totalGrants += plan.grants.length;
    console.log("");
  }
  console.log(`${apply ? "Granted" : "Would grant"} ${totalGrants} access rows across ${orgs.length} companies.`);
  if (!apply) console.log("Dry run only. Re-run with --apply (after the owner approves and a backup exists) to write.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => basePrisma.$disconnect());
