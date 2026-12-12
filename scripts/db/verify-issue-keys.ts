/**
 * Checks the M1 migration (board keys, per-board issue numbers) on a LOCAL database:
 *   - every board has a valid key, unique in its company, and the SQL key rules give the
 *     same keys as src/lib/board/keys.ts for a set of awkward names;
 *   - no two tickets on a board share a number, none is 0, and each board's counter is at
 *     least its highest number;
 *   - 20 tickets created at the same moment on one board get 20 different numbers with no
 *     gaps, and a board created without a key gets one picked from its name.
 * Creates a throwaway board and deletes it again.
 *
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> pnpm tsx scripts/db/verify-issue-keys.ts
 * Exit 0 = all pass, 1 = a check failed, 2 = setup problem.
 */
import { PrismaClient } from "@prisma/client";
import { isValidBoardKey, suggestBoardKey } from "../../src/lib/board/keys";

const NAMES = [
  "Engineering", "Dev Board", "Design Board", "Website relaunch", "Mobile app team board", "one two three four five",
  "Board", "  q3-launch!! ", "2024 plan", "3D", "", "Équipe", "x", "Straße plan", "ÆØÅ", "a b", "AB",
];

async function main() {
  const host = (() => { try { return new URL(process.env.DATABASE_URL ?? "").hostname; } catch { return ""; } })();
  if (!["127.0.0.1", "localhost", "::1"].includes(host)) {
    console.error(`Refusing: DATABASE_URL host "${host}" is not local.`);
    process.exit(2);
  }
  const db = new PrismaClient();
  let pass = 0, fail = 0;
  const check = (name: string, ok: boolean, detail = "") => {
    ok ? pass++ : fail++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
  };

  try {
    const boards = await db.board.findMany({ select: { id: true, organizationId: true, name: true, key: true, ticketCounter: true } });
    check("every board has a valid key", boards.every((b) => isValidBoardKey(b.key)), boards.filter((b) => !isValidBoardKey(b.key)).map((b) => b.name).join(", "));
    const seen = new Set<string>();
    const clash = boards.filter((b) => { const k = `${b.organizationId}/${b.key}`; const dup = seen.has(k); seen.add(k); return dup; });
    check("keys are unique in each company", clash.length === 0);

    let mismatch: string[] = [];
    for (const n of NAMES) {
      const [{ k }] = await db.$queryRawUnsafe<{ k: string }[]>(`SELECT iflow_board_key_base($1) AS k`, n);
      if (k !== suggestBoardKey(n)) mismatch.push(`${JSON.stringify(n)}: sql ${k}, ts ${suggestBoardKey(n)}`);
    }
    check("SQL and TypeScript pick the same keys", mismatch.length === 0, mismatch.join("; "));

    const [dupes] = await db.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT count(*) AS n FROM (SELECT "boardId", "number" FROM "Ticket" GROUP BY 1, 2 HAVING count(*) > 1) x`,
    );
    check("no two tickets on a board share a number", Number(dupes.n) === 0);
    check("no ticket is numbered 0", (await db.ticket.count({ where: { number: 0 } })) === 0);
    const [behind] = await db.$queryRawUnsafe<{ n: bigint }[]>(
      `SELECT count(*) AS n FROM "Board" b WHERE b."ticketCounter" < coalesce((SELECT max("number") FROM "Ticket" t WHERE t."boardId" = b."id"), 0)`,
    );
    check("each board's counter is at least its highest number", Number(behind.n) === 0);

    // A new board without a key, then 20 tickets at once.
    const project = await db.project.findFirstOrThrow({ select: { id: true, organizationId: true } });
    const user = await db.user.findFirstOrThrow({ where: { organizationId: project.organizationId }, select: { id: true } });
    const stamp = Date.now().toString(36);
    const board = await db.board.create({
      data: {
        organizationId: project.organizationId, projectId: project.id, name: "QA keys Website relaunch", slug: `qa-keys-${stamp}`, department: "GENERAL",
        columns: { create: [{ organizationId: project.organizationId, name: "To Do", order: 0, category: "TODO" }] },
      },
      include: { columns: true },
    });
    try {
      check("a board created without a key gets one from its name", /^QKWR\d*$/.test(board.key), board.key);
      const created = await Promise.all(
        Array.from({ length: 20 }, (_, i) =>
          db.ticket.create({
            data: { organizationId: project.organizationId, boardId: board.id, columnId: board.columns[0].id, title: `QA keys ${i}`, department: "GENERAL", order: i, createdById: user.id },
            select: { number: true },
          }),
        ),
      );
      const numbers = created.map((t) => t.number).sort((a, b) => a - b);
      check("20 tickets created at once get numbers 1-20", numbers.join(",") === Array.from({ length: 20 }, (_, i) => i + 1).join(","), numbers.join(","));
      const after = await db.board.findUniqueOrThrow({ where: { id: board.id }, select: { ticketCounter: true } });
      check("the board's counter is 20", after.ticketCounter === 20, String(after.ticketCounter));
      const bad = await db.board.create({
        data: { organizationId: project.organizationId, projectId: project.id, name: "QA bad key", slug: `qa-badkey-${stamp}`, department: "GENERAL", key: "lower" },
      }).then(() => false, () => true);
      check("the database refuses a malformed key", bad);
    } finally {
      await db.ticket.deleteMany({ where: { boardId: board.id } });
      await db.board.deleteMany({ where: { slug: { startsWith: "qa-" }, id: board.id } });
      await db.board.deleteMany({ where: { slug: `qa-badkey-${stamp}` } });
    }
  } finally {
    await db.$disconnect();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(2);
});
