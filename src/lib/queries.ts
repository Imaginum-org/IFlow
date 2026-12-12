import { cache } from "react";
import { currentOrgId, prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { getActiveProject } from "@/lib/project";
import { loadBoardColumnTickets } from "@/lib/board/tickets";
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
      columns: {
        orderBy: { order: "asc" },
        include: { _count: { select: { tickets: true } } },
      },
    },
  });

  if (!board) return board;

  // Done columns load one page (BE-13); the rest come through loadMoreColumnTickets.
  const { byColumn, nextCursor } = await loadBoardColumnTickets(board.id, board.columns);

  return {
    ...board,
    columns: board.columns.map(({ _count, ...col }) => ({
      ...col,
      tickets: byColumn.get(col.id) ?? [],
      ticketCount: _count.tickets,
      nextCursor: nextCursor.get(col.id) ?? null,
    })),
  };
});
