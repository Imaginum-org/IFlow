"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { getActiveProject } from "@/lib/project";
import { accessibleBoardIds, ticketAccessWhere, ticketHref, viewerOf } from "@/lib/authz/boards";
import { EMPTY_SEARCH, normalizeSearchQuery, SEARCH_PER_TYPE, type SearchResults } from "@/lib/search";
import { log } from "@/lib/log";
import { issueKey, parseIssueKey } from "@/lib/board/keys";

type Result<T> = { success: true; data: T } | { success: false; error: string };

/**
 * ⌘K search (BE-32) over the caller's company only (company-scoped client):
 *  - tickets: an exact key first (DEV-12, or a key the board had before), then title;
 *    only tickets the caller may see (board access or assigned)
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
    const visible = ticketAccessWhere(viewerOf(session.user));
    const ticketSelect = { id: true, number: true, title: true, boardId: true, board: { select: { name: true, key: true } } } as const;
    const parsedKey = parseIssueKey(q);

    const [byKey, byTitle, people, wiki, tracker, boardIds] = await Promise.all([
      parsedKey
        ? prisma.ticket.findMany({
            where: {
              AND: [
                visible,
                { number: parsedKey.number },
                { board: { OR: [{ key: parsedKey.boardKey }, { previousKeys: { has: parsedKey.boardKey } }] } },
              ],
            },
            select: ticketSelect,
            take: 2,
          })
        : Promise.resolve([]),
      prisma.ticket.findMany({
        where: { AND: [visible, { title: match }] },
        select: ticketSelect,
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

    const seen = new Set<string>();
    const tickets = [...byKey, ...byTitle].filter((t) => !seen.has(t.id) && seen.add(t.id)).slice(0, SEARCH_PER_TYPE);

    return {
      success: true,
      data: {
        tickets: tickets.map((t) => ({
          id: t.id,
          key: issueKey(t.board.key, t.number),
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
