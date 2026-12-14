/**
 * Loading a board's tickets (BE-13). Non-Done columns load in full; each
 * Done-category column loads DONE_PAGE_SIZE tickets in board order and the
 * rest page in through loadMoreColumnTickets (board.actions.ts), because Done
 * grows forever. Every query filters by boardId AND columnId so it can use the
 * existing (boardId, columnId) index; an index on (columnId, order, id) would
 * make deep pages cheaper and is listed as an approval item (no migration here).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getExtraAssigneesMap } from "@/lib/assignees";
import { getTrackerLinksForTickets } from "@/lib/page-tracker/server";
import { afterCursorWhere, DONE_PAGE_SIZE, pageOf, type TicketCursor } from "./cursor";

export const BOARD_TICKET_INCLUDE = {
  assignee: { select: { id: true, displayName: true, avatarColor: true } },
  labels: { select: { id: true, name: true, color: true } },
  // Cards show the epic (or a sub-task's parent) and how many sub-tasks an issue has (W2).
  parent: { select: { id: true, number: true, title: true, type: true } },
  // …and how many GitHub pull requests mention it (the PR badge).
  _count: { select: { comments: true, children: true, githubItems: { where: { item: { kind: "PULL_REQUEST" } } } } },
} as const;

const BOARD_ORDER = [{ order: "asc" as const }, { id: "asc" as const }];

/**
 * Which of a board's issues its board view shows (W4): all of them on a Kanban board, only the
 * active sprint's on a Scrum board (none while no sprint is running; the backlog plans the rest).
 */
export function boardTicketScope(board: { type: string }): Prisma.TicketWhereInput {
  return board.type === "SCRUM" ? { sprint: { state: "ACTIVE" } } : {};
}

type RawTicket = Awaited<ReturnType<typeof fetchRaw>>[number];

function fetchRaw(where: Prisma.TicketWhereInput, take?: number) {
  return prisma.ticket.findMany({ where, orderBy: BOARD_ORDER, include: BOARD_TICKET_INCLUDE, ...(take ? { take } : {}) });
}

/** Adds extra assignees and Page Tracker links (both fail-soft), as the board expects. */
export async function decorateTickets(tickets: RawTicket[]) {
  const ids = tickets.map((t) => t.id);
  const [extrasMap, trackerMap] = await Promise.all([getExtraAssigneesMap(ids), getTrackerLinksForTickets(ids)]);
  return tickets.map((t) => ({
    ...t,
    extraAssignees: (extrasMap.get(t.id) ?? []).map((user) => ({ user })),
    trackerLink: trackerMap.get(t.id) ?? null,
  }));
}

export type BoardTicket = Awaited<ReturnType<typeof decorateTickets>>[number];

/** One page of a column's tickets after `cursor` (null = from the start). */
export async function columnTicketPage(
  boardId: string,
  columnId: string,
  cursor: TicketCursor | null,
  size = DONE_PAGE_SIZE,
  scope: Prisma.TicketWhereInput = {},
) {
  const rows = await fetchRaw({ AND: [{ boardId, columnId, ...(cursor ? afterCursorWhere(cursor) : {}) }, scope] }, size + 1);
  const { items, nextCursor } = pageOf(rows, size);
  return { tickets: await decorateTickets(items), nextCursor };
}

/**
 * Tickets for the given columns of one board: full lists for non-Done
 * columns, the first page for Done columns. Returns per-column tickets plus
 * the column's total and next cursor.
 */
export async function loadBoardColumnTickets(
  boardId: string,
  columns: { id: string; category: string }[],
  scope: Prisma.TicketWhereInput = {},
) {
  const open = columns.filter((c) => c.category !== "DONE").map((c) => c.id);
  const done = columns.filter((c) => c.category === "DONE").map((c) => c.id);
  const [openRows, ...donePages] = await Promise.all([
    open.length ? fetchRaw({ AND: [{ boardId, columnId: { in: open } }, scope] }) : Promise.resolve([] as RawTicket[]),
    ...done.map(async (columnId) => {
      const rows = await fetchRaw({ AND: [{ boardId, columnId }, scope] }, DONE_PAGE_SIZE + 1);
      return { columnId, ...pageOf(rows, DONE_PAGE_SIZE) };
    }),
  ]);
  const all = await decorateTickets([...openRows, ...donePages.flatMap((p) => p.items)]);
  const byColumn = new Map<string, BoardTicket[]>();
  for (const t of all) {
    const list = byColumn.get(t.columnId) ?? [];
    list.push(t);
    byColumn.set(t.columnId, list);
  }
  const nextCursor = new Map(donePages.map((p) => [p.columnId, p.nextCursor]));
  return { byColumn, nextCursor };
}
