/**
 * Server-side board access checks. Every page, route and action that reads or
 * changes a board or its tickets goes through these (rule: ./board-policy.ts).
 * Queries use the company-scoped client, so they can never see another company.
 */
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { log } from "@/lib/log";
import {
  BoardAccessError,
  boardAccessWhere,
  boardManageDecision,
  bypassesBoardAcl,
  ticketAccessWhere,
  ticketHrefIfAllowed,
  type BoardViewer,
} from "./board-policy";

export {
  ASSIGNEE_NO_BOARD_ACCESS_MESSAGE,
  BoardAccessError,
  boardAccessWhere,
  ticketAccessWhere,
  bypassesBoardAcl,
  usersWithBoardAccessWhere,
  usersWithTicketAccessWhere,
  ticketHref,
  ticketHrefIfAllowed,
  linkedTicketView,
  type BoardViewer,
} from "./board-policy";

/** The viewer from a session user (`session.user`). */
export function viewerOf(user: { id: string; role: BoardViewer["role"] }): BoardViewer {
  return { id: user.id, role: user.role };
}

/** Ids of the boards `viewer` may open, or "all". Deduplicated per request. */
export const accessibleBoardIds = cache(async (viewerId: string, role: BoardViewer["role"]): Promise<Set<string> | "all"> => {
  if (bypassesBoardAcl(role)) return "all";
  const rows = await prisma.board.findMany({ where: boardAccessWhere({ id: viewerId, role }), select: { id: true } });
  return new Set(rows.map((r) => r.id));
});

/**
 * Links for tickets shown outside their board (Page Tracker work items):
 * ticketId → board link, My Tasks link (assignee without board access), or
 * null when the viewer may not open the ticket. At most one extra query.
 */
export async function ticketHrefsFor(
  viewer: BoardViewer,
  tickets: readonly { id: string; boardId: string }[],
): Promise<Map<string, string | null>> {
  if (tickets.length === 0) return new Map();
  const accessible = await accessibleBoardIds(viewer.id, viewer.role);
  const outside = accessible === "all" ? [] : [...new Set(tickets.filter((t) => !accessible.has(t.boardId)).map((t) => t.id))];
  const assigned = new Set<string>();
  if (outside.length > 0) {
    const rows = await prisma.ticket.findMany({
      where: { id: { in: outside }, ...ticketAccessWhere(viewer) },
      select: { id: true },
    });
    for (const r of rows) assigned.add(r.id);
  }
  return new Map(tickets.map((t) => [t.id, ticketHrefIfAllowed(t, accessible, assigned)]));
}

export async function canAccessBoard(viewer: BoardViewer, boardId: string): Promise<boolean> {
  if (typeof boardId !== "string" || !boardId) return false;
  const n = await prisma.board.count({ where: { id: boardId, ...boardAccessWhere(viewer) } });
  return n > 0;
}

/** Throws BoardAccessError("Board not found") unless `viewer` may open the board. */
export async function assertBoardAccess(viewer: BoardViewer, boardId: string): Promise<void> {
  if (!(await canAccessBoard(viewer, boardId))) {
    log.warn("authz.board.denied", { userId: viewer.id, boardId: typeof boardId === "string" ? boardId.slice(0, 40) : null });
    throw new BoardAccessError("Board not found");
  }
}

/** May `viewer` change this board's name, key and columns (boardManageDecision)? */
export async function canManageBoard(viewer: BoardViewer, boardId: string): Promise<boolean> {
  if (viewer.role !== "ADMIN" && viewer.role !== "MANAGER") return false;
  return boardManageDecision(viewer, await canAccessBoard(viewer, boardId));
}

/**
 * Throws BoardAccessError unless `viewer` may change the board's setup. Someone who can't
 * open the board hears "Board not found", so a refusal never confirms the board exists.
 */
export async function assertCanManageBoard(viewer: BoardViewer, boardId: string): Promise<void> {
  if (!(await canAccessBoard(viewer, boardId))) {
    log.warn("authz.board.denied", { userId: viewer.id, boardId: typeof boardId === "string" ? boardId.slice(0, 40) : null });
    throw new BoardAccessError("Board not found");
  }
  if (!boardManageDecision(viewer, true)) {
    log.warn("authz.board.manage_denied", { userId: viewer.id, boardId: boardId.slice(0, 40) });
    throw new BoardAccessError("Only admins and managers can change this board");
  }
}

/**
 * Throws BoardAccessError("Ticket not found") unless `viewer` may work on the
 * ticket (board access, or assigned to it). Returns the ticket's board.
 */
export async function assertTicketAccess(viewer: BoardViewer, ticketId: string): Promise<{ boardId: string }> {
  if (typeof ticketId !== "string" || !ticketId) throw new BoardAccessError("Ticket not found"); // malformed: not worth a log line
  const t = await prisma.ticket.findFirst({
    where: { id: ticketId, ...ticketAccessWhere(viewer) },
    select: { boardId: true },
  });
  if (!t) {
    log.warn("authz.ticket.denied", { userId: viewer.id, ticketId: ticketId.slice(0, 40) });
    throw new BoardAccessError("Ticket not found");
  }
  return t;
}
