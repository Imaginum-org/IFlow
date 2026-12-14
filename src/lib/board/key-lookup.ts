/**
 * Finding an issue by its key (DEV-42), wherever the key came from:
 *  - its current key: the board's key, or a key the board had before it was renamed (previousKeys);
 *  - a key it had on a board it left (W5): DEV-12 moved to WEB as WEB-57, so DEV-12 is kept in
 *    TicketKeyAlias and still opens it.
 *
 * Every lookup by key goes through here, so links, search, chat previews and filters all agree.
 */
import type { Prisma } from "@prisma/client";

export type ParsedKey = { boardKey: string; number: number };

const boardHasKey = (boardKey: string): Prisma.BoardWhereInput => ({ OR: [{ key: boardKey }, { previousKeys: { has: boardKey } }] });

/** Prisma `where` for the issue that has, or had, this key. */
export function issueKeyWhere(p: ParsedKey): Prisma.TicketWhereInput {
  return {
    OR: [
      { number: p.number, board: boardHasKey(p.boardKey) },
      { keyAliases: { some: { number: p.number, board: boardHasKey(p.boardKey) } } },
    ],
  };
}

/** Select these with a ticket to check a key against it in code (matchesIssueKey). */
export const KEY_MATCH_SELECT = {
  number: true,
  board: { select: { key: true, previousKeys: true } },
  keyAliases: { select: { number: true, board: { select: { key: true, previousKeys: true } } } },
} satisfies Prisma.TicketSelect;

type BoardKeys = { key: string; previousKeys: readonly string[] };
export type KeyMatchRow = { number: number; board: BoardKeys; keyAliases?: readonly { number: number; board: BoardKeys }[] };

const has = (b: BoardKeys, boardKey: string) => b.key === boardKey || b.previousKeys.includes(boardKey);

/**
 * How well `row` answers to the key: 3 = its current key, 2 = an old key of its board, 1 = a key
 * it had on a board it left, 0 = not at all. When two issues answer to one key (only possible
 * through old keys), the higher score wins.
 */
export function keyMatchScore(row: KeyMatchRow, p: ParsedKey): number {
  if (row.number === p.number && row.board.key === p.boardKey) return 3;
  if (row.number === p.number && has(row.board, p.boardKey)) return 2;
  if (row.keyAliases?.some((a) => a.number === p.number && has(a.board, p.boardKey))) return 1;
  return 0;
}

export function matchesIssueKey(row: KeyMatchRow, p: ParsedKey): boolean {
  return keyMatchScore(row, p) > 0;
}

/** The best match for the key among `rows`, or undefined. */
export function bestKeyMatch<T extends KeyMatchRow>(rows: readonly T[], p: ParsedKey): T | undefined {
  let best: T | undefined;
  let score = 0;
  for (const r of rows) {
    const s = keyMatchScore(r, p);
    if (s > score) {
      best = r;
      score = s;
    }
  }
  return best;
}
