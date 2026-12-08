import { cache } from "react";
import { currentOrgId, prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { getActiveProject } from "@/lib/project";
import { getExtraAssigneesMap } from "@/lib/assignees";
import { getTrackerLinksForTickets } from "@/lib/page-tracker/server";
import { getHeavyCachedUsers, getHeavyCachedLabels, getHeavyCachedProjects, getHeavyCachedBoards } from "@/lib/cached";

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
export const getCachedBoards = cache(async () => getHeavyCachedBoards(await currentOrgId()));

// Deduplicate board fetch between generateMetadata and page() for /board/[boardId]
export const getCachedBoard = cache(async (boardId: string) => {
  const board = await prisma.board.findUnique({
    where: { id: boardId },
    include: {
      columns: {
        orderBy: { order: "asc" },
        include: {
          tickets: {
            orderBy: { order: "asc" },
            include: {
              assignee: { select: { id: true, displayName: true, avatarColor: true } },
              labels: { select: { id: true, name: true, color: true } },
              _count: { select: { comments: true } },
            },
          },
        },
      },
    },
  });

  if (!board) return board;

  // Attach multi-assignees additively (fail-soft until migration is applied).
  const ticketIds = board.columns.flatMap((c) => c.tickets.map((t) => t.id));
  const [extrasMap, trackerMap] = await Promise.all([
    getExtraAssigneesMap(ticketIds),
    // Page Tracker breadcrumbs — additive and fail-soft like the line above.
    getTrackerLinksForTickets(ticketIds),
  ]);

  return {
    ...board,
    columns: board.columns.map((col) => ({
      ...col,
      tickets: col.tickets.map((t) => ({
        ...t,
        extraAssignees: (extrasMap.get(t.id) ?? []).map((user) => ({ user })),
        trackerLink: trackerMap.get(t.id) ?? null,
      })),
    })),
  };
});
