import { cache } from "react";
import { currentOrgId, prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { getActiveProject } from "@/lib/project";
import { boardTicketScope, loadBoardColumnTickets } from "@/lib/board/tickets";
import { getHeavyCachedUsers, getHeavyCachedLabels, getHeavyCachedProjects, getHeavyCachedBoards, getHeavyCachedBranding } from "@/lib/cached";
import { accessibleBoardIds, boardAccessWhere, viewerOf } from "@/lib/authz/boards";

// Deduplicate auth() calls within a single render tree (layout + page both call auth)
export const getCachedSession = cache(auth);

// Deduplicate getActiveProject() calls within a single render tree
export const getCachedActiveProject = cache(getActiveProject);

// Reference data for the signed-in organization. React `cache` dedupes within
// one render; the per-organization data cache (src/lib/cached.ts) serves repeat
// navigations without a database round-trip.
export const getCachedUsers = cache(async () => getHeavyCachedUsers(await currentOrgId()));
export const getCachedLabels = cache(async () => getHeavyCachedLabels(await currentOrgId()));
export const getCachedProjects = cache(async () => getHeavyCachedProjects(await currentOrgId()));
export const getCachedBranding = cache(async () => getHeavyCachedBranding(await currentOrgId()));
/** The company's boards that the signed-in person may open (board access lists; admins see all). */
export const getCachedBoards = cache(async () => {
  const [session, all] = await Promise.all([getCachedSession(), getHeavyCachedBoards(await currentOrgId())]);
  if (!session?.user?.id) return [];
  const allowed = await accessibleBoardIds(session.user.id, session.user.role);
  return allowed === "all" ? all : all.filter((b) => allowed.has(b.id));
});

/**
 * A board without its cards, for its List, Backlog and Reports views (W3/W4): columns, open and
 * recent sprints, and member ids. Null when it doesn't exist or the viewer can't open it.
 */
export const getCachedBoardMeta = cache(async (boardId: string) => {
  const session = await getCachedSession();
  if (!session?.user?.id || typeof boardId !== "string") return null;
  return prisma.board.findFirst({
    where: { id: boardId, ...boardAccessWhere(viewerOf(session.user)) },
    include: {
      members: { select: { id: true } },
      columns: { orderBy: { order: "asc" }, select: { id: true, name: true, order: true, category: true } },
      sprints: {
        where: { OR: [{ state: { not: "CLOSED" } }, { completedAt: { gte: new Date(Date.now() - 180 * 86_400_000) } }] },
        orderBy: [{ createdAt: "asc" }],
        select: { id: true, name: true, goal: true, state: true, startDate: true, endDate: true, completedAt: true },
      },
    },
  });
});

// Deduplicate board fetch between generateMetadata and page() for /board/[boardId].
// Returns null (→ 404) when the board doesn't exist OR the signed-in person has no access to it.
export const getCachedBoard = cache(async (boardId: string) => {
  const session = await getCachedSession();
  if (!session?.user?.id || typeof boardId !== "string") return null;
  const board = await prisma.board.findFirst({
    where: { id: boardId, ...boardAccessWhere(viewerOf(session.user)) },
    include: {
      // The board's access list (ids only): the assignee picker offers just these people (QA-14).
      members: { select: { id: true } },
      // Scrum boards show the running sprint (W4).
      sprints: { where: { state: "ACTIVE" }, take: 1 },
    },
  });

  if (!board) return board;
  // Scrum: only the active sprint's issues, and column counts to match.
  const scope = boardTicketScope(board);
  const columns = await prisma.column.findMany({
    where: { boardId: board.id },
    orderBy: { order: "asc" },
    include: { _count: { select: { tickets: { where: scope } } } },
  });

  // Done columns load one page (BE-13); the rest come through loadMoreColumnTickets.
  const { byColumn, nextCursor } = await loadBoardColumnTickets(board.id, columns, scope);

  return {
    ...board,
    activeSprint: board.sprints[0] ?? null,
    columns: columns.map(({ _count, ...col }) => ({
      ...col,
      tickets: byColumn.get(col.id) ?? [],
      ticketCount: _count.tickets,
      nextCursor: nextCursor.get(col.id) ?? null,
    })),
  };
});
