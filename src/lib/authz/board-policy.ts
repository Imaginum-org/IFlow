/**
 * Who may open a board, as pure functions (no database), so the rule is unit
 * tested and lives in one place. The database-backed helpers that apply it are
 * in ./boards.ts.
 *
 * Rule (v1):
 *  - Roles in BOARD_ACL_BYPASS_ROLES see every board of their company.
 *  - Everyone else sees the boards whose access list (`Board.members`,
 *    the `_BoardAccess` table, edited in People → Manage access) contains them.
 *  - On a single ticket, its primary and extra assignees may also work on it,
 *    so work handed to someone never becomes unreachable for them.
 */
import type { Role } from "@prisma/client";

/**
 * Roles that ignore board access lists. Managers deliberately follow the list
 * like Members (decision 2026-12-09). To let Managers see every board again,
 * add "MANAGER" here; nothing else needs to change.
 */
export const BOARD_ACL_BYPASS_ROLES: readonly Role[] = ["ADMIN"];

export type BoardViewer = { id: string; role: Role };

export function bypassesBoardAcl(role: Role): boolean {
  return BOARD_ACL_BYPASS_ROLES.includes(role);
}

/** May `viewer` open a board whose access list is `memberIds`? */
export function boardAccessDecision(viewer: BoardViewer, memberIds: readonly string[]): boolean {
  return bypassesBoardAcl(viewer.role) || memberIds.includes(viewer.id);
}

/**
 * May `viewer` change a board's setup (name, key, columns)? Admins always; Managers on the
 * boards they can open. Members never. `hasAccess` is boardAccessDecision for this board.
 */
export function boardManageDecision(viewer: BoardViewer, hasAccess: boolean): boolean {
  if (viewer.role === "ADMIN") return true;
  return viewer.role === "MANAGER" && hasAccess;
}

/** May `viewer` work on one ticket (board access, or assigned to it)? */
export function ticketAccessDecision(
  viewer: BoardViewer,
  ticket: { boardMemberIds: readonly string[]; assigneeId: string | null; extraAssigneeIds: readonly string[] },
): boolean {
  return (
    boardAccessDecision(viewer, ticket.boardMemberIds) ||
    ticket.assigneeId === viewer.id ||
    ticket.extraAssigneeIds.includes(viewer.id)
  );
}

/** Prisma `where` for boards `viewer` may open (empty object = all of the company's boards). */
export function boardAccessWhere(viewer: BoardViewer): { members?: { some: { id: string } } } {
  return bypassesBoardAcl(viewer.role) ? {} : { members: { some: { id: viewer.id } } };
}

/** Prisma `where` for tickets `viewer` may see (same rule as ticketAccessDecision). */
export function ticketAccessWhere(viewer: BoardViewer):
  | Record<string, never>
  | { OR: [{ board: { members: { some: { id: string } } } }, { assigneeId: string }, { extraAssignees: { some: { userId: string } } }] } {
  if (bypassesBoardAcl(viewer.role)) return {};
  return {
    OR: [
      { board: { members: { some: { id: viewer.id } } } },
      { assigneeId: viewer.id },
      { extraAssignees: { some: { userId: viewer.id } } },
    ],
  };
}

/** Thrown when a board or ticket is missing OR not visible to the caller (same message, so ids can't be probed). */
export class BoardAccessError extends Error {
  constructor(message = "Board not found") {
    super(message);
    this.name = "BoardAccessError";
  }
}

/**
 * Prisma `where` on User: the people who may open board `boardId` (bypass
 * roles, or listed on its access list). Use it to pick who may be assigned
 * work on the board.
 */
export function usersWithBoardAccessWhere(boardId: string): {
  OR: [{ role: { in: Role[] } }, { accessibleBoards: { some: { id: string } } }];
} {
  return { OR: [{ role: { in: [...BOARD_ACL_BYPASS_ROLES] } }, { accessibleBoards: { some: { id: boardId } } }] };
}

/** Refusal when a NEW assignee can't open the ticket's board (QA-14). */
export const ASSIGNEE_NO_BOARD_ACCESS_MESSAGE =
  "That person can't open this board. An admin can add them in People → Manage access.";

/**
 * Prisma `where` on User: the people who may work on one ticket (board access,
 * or assigned to it). Same rule as ticketAccessDecision, seen from the user
 * side. Use it to pick who may be notified about the ticket (@mentions).
 */
export function usersWithTicketAccessWhere(ticket: { id: string; boardId: string }): {
  OR: [
    { role: { in: Role[] } },
    { accessibleBoards: { some: { id: string } } },
    { ticketsAssigned: { some: { id: string } } },
    { ticketAssignments: { some: { ticketId: string } } },
  ];
} {
  return {
    OR: [
      { role: { in: [...BOARD_ACL_BYPASS_ROLES] } },
      { accessibleBoards: { some: { id: ticket.boardId } } },
      { ticketsAssigned: { some: { id: ticket.id } } },
      { ticketAssignments: { some: { ticketId: ticket.id } } },
    ],
  };
}

/**
 * In-app link to a ticket. Opens it on its board when the viewer may open that
 * board (`accessible` from accessibleBoardIds), otherwise in My Tasks: people
 * assigned to a ticket on a board they can't open still reach it there.
 * Ids are URL-encoded so a malformed id can never change the path.
 */
export function ticketHref(ticket: { id: string; boardId: string }, accessible: ReadonlySet<string> | "all"): string {
  const id = encodeURIComponent(ticket.id);
  if (accessible === "all" || accessible.has(ticket.boardId)) {
    return `/board/${encodeURIComponent(ticket.boardId)}?ticket=${id}`;
  }
  return `/my-tasks?ticket=${id}`;
}

/**
 * Like ticketHref, but null when the viewer may not open the ticket at all
 * (no access to its board and not assigned to it), so a page that shows a
 * ticket outside its board (e.g. a Page Tracker work item) never links to a
 * 404. `assignedTicketIds`: the tickets the viewer is assigned to.
 */
export function ticketHrefIfAllowed(
  ticket: { id: string; boardId: string },
  accessible: ReadonlySet<string> | "all",
  assignedTicketIds: ReadonlySet<string>,
): string | null {
  if (accessible === "all" || accessible.has(ticket.boardId) || assignedTicketIds.has(ticket.id)) {
    return ticketHref(ticket, accessible);
  }
  return null;
}

/**
 * A ticket shown outside its board, with its server-decided `href`. When the
 * viewer may not open it (href null), its board and column names are withheld
 * too, so the client only learns that a linked ticket exists.
 */
export function linkedTicketView<T extends { board: unknown; column: unknown }>(
  ticket: T,
  href: string | null,
): Omit<T, "board" | "column"> & { board: T["board"] | null; column: T["column"] | null; href: string | null } {
  if (href) return { ...ticket, href };
  return { ...ticket, board: null, column: null, href: null };
}
