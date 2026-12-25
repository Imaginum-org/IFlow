"use server";

import { auth } from "@/lib/auth";
import { hasTool } from "@/lib/tools";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { getActiveProject } from "@/lib/project";
import { accessibleBoardIds, ticketAccessWhere, ticketHref, viewerOf } from "@/lib/authz/boards";
import { EMPTY_SEARCH, normalizeSearchQuery, SEARCH_PER_TYPE, snippetAround, type SearchResults } from "@/lib/search";
import { channelReadWhere } from "@/lib/chat/access";
import { dmMembersOf, peopleLabel } from "@/lib/chat/rules";
import { log } from "@/lib/log";
import { issueKey, parseIssueKey } from "@/lib/board/keys";
import { bestKeyMatch, issueKeyWhere, KEY_MATCH_SELECT } from "@/lib/board/key-lookup";

type Result<T> = { success: true; data: T } | { success: false; error: string };

/**
 * ⌘K search (BE-32) over the caller's company only (company-scoped client):
 *  - tickets: an exact key first (DEV-12, or a key the board had before), then title;
 *    only tickets the caller may see (board access or assigned)
 *  - people: active members by display name or username
 *  - wiki: document titles
 *  - tracker: Page Tracker pages (not archived) in the active project
 *  - messages: chat messages in channels the caller can read (public channels, and
 *    private channels and DMs they belong to); deleted messages never match
 * A tool an admin turned off for the caller is never searched.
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
    const can = (tool: Parameters<typeof hasTool>[1]) => hasTool(session.user, tool);

    const [byKey, byTitle, people, wiki, tracker, boardIds, messages] = await Promise.all([
      parsedKey
        ? prisma.ticket
            .findMany({
              where: { AND: [visible, issueKeyWhere(parsedKey)] },
              select: { ...ticketSelect, ...KEY_MATCH_SELECT, board: { select: { name: true, key: true, previousKeys: true } } },
              take: 3,
            })
            .then((rows) => {
              const best = bestKeyMatch(rows, parsedKey);
              return best ? [best] : [];
            })
        : Promise.resolve([]),
      prisma.ticket.findMany({
        where: { AND: [visible, { title: match }] },
        select: ticketSelect,
        orderBy: { updatedAt: "desc" },
        take: SEARCH_PER_TYPE,
      }),
      can("people")
        ? prisma.user.findMany({
            where: { isActive: true, OR: [{ displayName: match }, { username: match }] },
            select: { id: true, displayName: true, username: true, avatarColor: true },
            orderBy: { displayName: "asc" },
            take: SEARCH_PER_TYPE,
          })
        : Promise.resolve([]),
      can("docs")
        ? prisma.notebook.findMany({
            where: { title: match },
            select: { id: true, title: true },
            orderBy: { updatedAt: "desc" },
            take: SEARCH_PER_TYPE,
          })
        : Promise.resolve([]),
      project && can("tracker")
        ? prisma.trackerPage.findMany({
            where: { projectId: project.id, archivedAt: null, name: match },
            select: { id: true, name: true },
            orderBy: { updatedAt: "desc" },
            take: SEARCH_PER_TYPE,
          })
        : Promise.resolve([]),
      accessibleBoardIds(session.user.id, session.user.role),
      can("chat")
        ? prisma.message
            .findMany({
              where: { deletedAt: null, kind: "USER", body: match, channel: channelReadWhere(session.user.id) },
              select: {
                id: true,
                body: true,
                parentId: true,
                channelId: true,
                author: { select: { displayName: true } },
                channel: { select: { kind: true, name: true, dmKey: true } },
              },
              orderBy: { createdAt: "desc" },
              take: SEARCH_PER_TYPE,
            })
            .catch((error) => {
              log.warn("search.messages_failed", { error });
              return [];
            })
        : Promise.resolve([]),
    ]);

    // Names for the direct messages among the results.
    const dmPeople = new Set(messages.flatMap((m) => (m.channel.dmKey ? dmMembersOf(m.channel.dmKey) : [])));
    dmPeople.delete(session.user.id);
    const names = dmPeople.size
      ? new Map((await prisma.user.findMany({ where: { id: { in: [...dmPeople] } }, select: { id: true, displayName: true } })).map((u) => [u.id, u.displayName]))
      : new Map<string, string>();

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
        wiki: wiki.map((n) => ({ id: n.id, title: n.title, href: `/docs/${n.id}` })),
        tracker: tracker.map((p) => ({ id: p.id, name: p.name, href: `/page-tracker/${p.id}` })),
        messages: messages.map((m) => ({
          id: m.id,
          snippet: snippetAround(m.body, q),
          author: m.author?.displayName ?? "Someone",
          where:
            m.channel.kind === "DM"
              ? peopleLabel(dmMembersOf(m.channel.dmKey ?? "").filter((id) => id !== session.user.id).map((id) => names.get(id) ?? "Someone"))
              : `#${m.channel.name}`,
          href: m.parentId ? `/chat/${m.channelId}?thread=${m.parentId}&m=${m.id}` : `/chat/${m.channelId}?m=${m.id}`,
        })),
      },
    };
  } catch (error) {
    log.error("search.failed", { error });
    return { success: false, error: "Search failed" };
  }
}
