"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { getActiveProject } from "@/lib/project";
import { accessibleBoardIds, ticketAccessWhere, ticketHref, viewerOf } from "@/lib/authz/boards";
import { EMPTY_SEARCH, normalizeSearchQuery, SEARCH_PER_TYPE, type SearchResults } from "@/lib/search";
import { log } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };

/**
 * ⌘K search (BE-32) over the caller's company only (company-scoped client):
 *  - tickets: title, only tickets the caller may see (board access or assigned)
 *  - people: active members by display name or username
 *  - wiki: notebook titles
 *  - tracker: Page Tracker pages (not archived) in the active project
 * Up to SEARCH_PER_TYPE (8) of each, most recently changed first.
 * Rate-limited to 60 searches per minute per user. A query shorter than
 * 2 characters returns empty lists.
 */
export async function searchEverything(input: { q: string }): Promise<Result<SearchResults>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const q = normalizeSearchQuery(input?.q);
    if (!q) return { success: true, data: EMPTY_SEARCH };
    if (!(await rateLimit(`search:user:${session.user.id}`, 60, 60_000)).ok) {
      return { success: false, error: "Searching too fast. Wait a moment and try again." };
    }

    const match = { contains: q, mode: "insensitive" as const };
    const project = await getActiveProject().catch(() => null);

    const [tickets, people, wiki, tracker, boardIds] = await Promise.all([
      prisma.ticket.findMany({
        where: { AND: [ticketAccessWhere(viewerOf(session.user)), { title: match }] },
        select: { id: true, title: true, boardId: true, board: { select: { name: true } } },
        orderBy: { updatedAt: "desc" },
        take: SEARCH_PER_TYPE,
      }),
      prisma.user.findMany({
        where: { isActive: true, OR: [{ displayName: match }, { username: match }] },
        select: { id: true, displayName: true, username: true, avatarColor: true },
        orderBy: { displayName: "asc" },
        take: SEARCH_PER_TYPE,
      }),
      prisma.notebook.findMany({
        where: { title: match },
        select: { id: true, title: true },
        orderBy: { updatedAt: "desc" },
        take: SEARCH_PER_TYPE,
      }),
      project
        ? prisma.trackerPage.findMany({
            where: { projectId: project.id, archivedAt: null, name: match },
            select: { id: true, name: true },
            orderBy: { updatedAt: "desc" },
            take: SEARCH_PER_TYPE,
          })
        : Promise.resolve([]),
      accessibleBoardIds(session.user.id, session.user.role),
    ]);

    return {
      success: true,
      data: {
        tickets: tickets.map((t) => ({
          id: t.id,
          title: t.title,
          boardId: t.boardId,
          boardName: t.board.name,
          href: ticketHref(t, boardIds),
        })),
        people: people.map((u) => ({ ...u, href: `/people/${u.id}` })),
        wiki: wiki.map((n) => ({ id: n.id, title: n.title, href: `/wiki/${n.id}` })),
        tracker: tracker.map((p) => ({ id: p.id, name: p.name, href: `/page-tracker/${p.id}` })),
      },
    };
  } catch (error) {
    log.error("search.failed", { error });
    return { success: false, error: "Search failed" };
  }
}
