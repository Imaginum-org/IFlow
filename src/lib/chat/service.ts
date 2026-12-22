/**
 * Reading chat: the viewer's channel list, messages (pages and changes), threads and the
 * shape the browser gets. Every query goes through the company-scoped client, and channel
 * access is checked by the callers with src/lib/chat/access.ts.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { accessibleBoardIds, ticketAccessWhere, ticketHref, viewerOf } from "@/lib/authz/boards";
import type { RelatedIssue } from "@/lib/board/relations";
import { issueKey, parseIssueKey } from "@/lib/board/keys";
import { bestKeyMatch, issueKeyWhere, KEY_MATCH_SELECT } from "@/lib/board/key-lookup";
import { log } from "@/lib/log";
import { DEFAULT_CHANNEL_NAME, dmMembersOf, isUnread, issueKeysIn, MESSAGES_PAGE, peopleLabel } from "./rules";
import type { ChatViewer } from "./access";
import type { ChatChannelSummary, ChatMessage, ChatUser } from "./types";

const userSelect = { id: true, displayName: true, avatarColor: true, username: true } as const;

const issueSelect = {
  id: true,
  title: true,
  type: true,
  priority: true,
  boardId: true,
  ...KEY_MATCH_SELECT,
  column: { select: { name: true, category: true } },
  assignee: { select: { id: true, displayName: true, avatarColor: true } },
} as const;
type IssueRow = Prisma.TicketGetPayload<{ select: typeof issueSelect }>;

export const messageSelect = {
  id: true,
  channelId: true,
  kind: true,
  authorId: true,
  parentId: true,
  body: true,
  ticketId: true,
  replyCount: true,
  lastReplyAt: true,
  editedAt: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
  author: { select: userSelect },
  reactions: { select: { emoji: true, userId: true, user: { select: { displayName: true } } }, orderBy: { createdAt: "asc" } },
  ticket: { select: issueSelect },
} as const satisfies Prisma.MessageSelect;
export type MessageRow = Prisma.MessageGetPayload<{ select: typeof messageSelect }>;

const toUser = (u: { id: string; displayName: string; avatarColor: string | null; username?: string | null }): ChatUser => ({
  id: u.id,
  displayName: u.displayName,
  avatarColor: u.avatarColor ?? "#5B5FEF",
  ...(u.username ? { username: u.username } : {}),
});

/* ─────────────────────────── #general ─────────────────────────── */

/**
 * The company's default channel, created on first use, with the viewer in it. Everyone
 * active joins it the first time they open chat; nobody can leave it.
 */
export async function ensureDefaultChannel(viewer: Pick<ChatViewer, "id">): Promise<string> {
  let channel = await prisma.channel.findFirst({ where: { isDefault: true }, select: { id: true } });
  if (!channel) {
    try {
      const active = await prisma.user.findMany({ where: { isActive: true }, select: { id: true } });
      channel = await prisma.channel.create({
        data: {
          kind: "PUBLIC",
          name: DEFAULT_CHANNEL_NAME,
          isDefault: true,
          topic: "Company-wide announcements and conversation",
          createdById: viewer.id,
          members: { create: active.map((u) => ({ userId: u.id })) },
        },
        select: { id: true },
      });
    } catch (error) {
      // Someone else created it at the same moment (or a channel already uses the name).
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
      channel = await prisma.channel.findFirst({ where: { isDefault: true }, select: { id: true } });
      if (!channel) {
        // A channel someone made by hand is called #general: it becomes the default one.
        channel = await prisma.channel.findFirst({ where: { name: DEFAULT_CHANNEL_NAME, kind: "PUBLIC" }, select: { id: true } });
        if (!channel) throw error;
        await prisma.channel.updateMany({ where: { id: channel.id }, data: { isDefault: true, archivedAt: null } });
      }
    }
  }
  await prisma.channelMember.createMany({ data: [{ channelId: channel.id, userId: viewer.id }], skipDuplicates: true });
  return channel.id;
}

/* ─────────────────────────── channel list ─────────────────────────── */

/** The channels and direct messages the viewer belongs to (not archived), for the chat sidebar. */
export async function channelList(viewer: Pick<ChatViewer, "id">): Promise<ChatChannelSummary[]> {
  const memberships = await prisma.channelMember.findMany({
    where: { userId: viewer.id, channel: { archivedAt: null } },
    select: {
      lastReadAt: true,
      channel: {
        select: {
          id: true,
          kind: true,
          name: true,
          topic: true,
          isDefault: true,
          projectId: true,
          dmKey: true,
          createdById: true,
          createdAt: true,
          lastMessageAt: true,
          archivedAt: true,
          _count: { select: { members: true } },
        },
      },
    },
  });

  const dmUserIds = new Set<string>();
  for (const m of memberships) if (m.channel.dmKey) for (const id of dmMembersOf(m.channel.dmKey)) if (id !== viewer.id) dmUserIds.add(id);
  const users = dmUserIds.size
    ? await prisma.user.findMany({ where: { id: { in: [...dmUserIds] } }, select: { ...userSelect, isActive: true } })
    : [];
  const byId = new Map(users.map((u) => [u.id, u]));

  const out: ChatChannelSummary[] = [];
  for (const { lastReadAt, channel: c } of memberships) {
    // A direct message shows up once it has a message, or for the person who started it.
    if (c.kind === "DM" && c.lastMessageAt.getTime() <= c.createdAt.getTime() + 5 && c.createdById !== viewer.id) continue;
    const others = c.dmKey ? dmMembersOf(c.dmKey).filter((id) => id !== viewer.id).map((id) => byId.get(id)).filter((u) => !!u) : [];
    out.push({
      id: c.id,
      kind: c.kind,
      name: c.name,
      label: c.kind === "DM" ? peopleLabel(others.map((u) => u.displayName)) : c.name ?? "",
      topic: c.topic,
      isDefault: c.isDefault,
      archived: !!c.archivedAt,
      projectId: c.projectId,
      dmUsers: others.map(toUser),
      unread: isUnread(c.lastMessageAt, lastReadAt),
      member: true,
      memberCount: c._count.members,
      lastMessageAt: c.lastMessageAt.toISOString(),
    });
  }
  return out.sort((a, b) =>
    a.kind === "DM" && b.kind === "DM"
      ? b.lastMessageAt.localeCompare(a.lastMessageAt)
      : a.kind === "DM"
        ? 1
        : b.kind === "DM"
          ? -1
          : Number(b.isDefault) - Number(a.isDefault) || a.label.localeCompare(b.label),
  );
}

/** Ids of the viewer's channels and DMs with unread messages (the sidebar badge). */
export async function unreadChannelIds(userId: string): Promise<string[]> {
  try {
    const rows = await prisma.channelMember.findMany({
      where: { userId, channel: { archivedAt: null } },
      select: { lastReadAt: true, channel: { select: { id: true, lastMessageAt: true } } },
    });
    return rows.filter((r) => isUnread(r.channel.lastMessageAt, r.lastReadAt)).map((r) => r.channel.id);
  } catch (error) {
    // Chat must never break the page around it (for example before its migration has run).
    log.warn("chat.unread_failed", { error });
    return [];
  }
}

/* ─────────────────────────── messages ─────────────────────────── */

/** Top-level messages of a channel: the newest page, an older page (`before`), or what changed since `since`. */
export async function channelMessages(
  channelId: string,
  viewer: ChatViewer,
  opts: { before?: { createdAt: Date; id: string } | null; since?: Date | null } = {},
): Promise<{ messages: ChatMessage[]; hasMore: boolean }> {
  if (opts.since) {
    const rows = await prisma.message.findMany({
      where: { channelId, parentId: null, updatedAt: { gte: opts.since } },
      select: messageSelect,
      orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
      take: 200,
    });
    return { messages: await serializeMessages(rows, viewer), hasMore: rows.length === 200 };
  }
  const before = opts.before;
  const rows = await prisma.message.findMany({
    where: {
      channelId,
      parentId: null,
      ...(before ? { OR: [{ createdAt: { lt: before.createdAt } }, { createdAt: before.createdAt, id: { lt: before.id } }] } : {}),
    },
    select: messageSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MESSAGES_PAGE + 1,
  });
  const hasMore = rows.length > MESSAGES_PAGE;
  const page = rows.slice(0, MESSAGES_PAGE).reverse();
  return { messages: await serializeMessages(page, viewer), hasMore };
}

/** A thread: its first message and the replies (oldest first), or what changed since `since`. */
export async function threadMessages(
  root: MessageRow,
  viewer: ChatViewer,
  since?: Date | null,
): Promise<{ root: ChatMessage; replies: ChatMessage[] }> {
  const replies = await prisma.message.findMany({
    where: { parentId: root.id, ...(since ? { updatedAt: { gte: since } } : {}) },
    select: messageSelect,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: 500,
  });
  const [r, ...rest] = await serializeMessages([root, ...replies], viewer);
  return { root: r!, replies: rest };
}

/** Shape rows for the browser: reactions grouped, issue previews resolved for THIS viewer. */
export async function serializeMessages(rows: MessageRow[], viewer: ChatViewer): Promise<ChatMessage[]> {
  if (rows.length === 0) return [];
  const access = viewerOf(viewer);
  const live = rows.filter((r) => !r.deletedAt);

  // Who replied in each thread (up to 3 faces).
  const threaded = rows.filter((r) => r.replyCount > 0).map((r) => r.id);
  const replyAuthors = threaded.length
    ? await prisma.message.findMany({
        where: { parentId: { in: threaded }, deletedAt: null, authorId: { not: null } },
        distinct: ["parentId", "authorId"],
        select: { parentId: true, author: { select: userSelect } },
        orderBy: { createdAt: "asc" },
      })
    : [];
  const repliersOf = new Map<string, ChatUser[]>();
  for (const r of replyAuthors) {
    if (!r.parentId || !r.author) continue;
    const list = repliersOf.get(r.parentId) ?? [];
    if (list.length < 3) list.push(toUser(r.author));
    repliersOf.set(r.parentId, list);
  }

  // Issue keys in the text, resolved only among issues the viewer can open.
  const keysByMessage = new Map(live.map((r) => [r.id, r.kind === "USER" ? issueKeysIn(r.body) : []]));
  const wanted = [...new Set([...keysByMessage.values()].flat())].slice(0, 100);
  const parsed = wanted.map((k) => ({ key: k, p: parseIssueKey(k)! })).filter((x) => x.p);
  const eventTicketIds = live.flatMap((r) => (r.ticket ? [r.ticket.id] : []));

  const [byKeyRows, visibleEvents, boardIds] = await Promise.all([
    parsed.length
      ? prisma.ticket.findMany({
          where: {
            AND: [
              ticketAccessWhere(access),
              { OR: parsed.map(({ p }) => issueKeyWhere(p)) },
            ],
          },
          select: issueSelect,
          take: 200,
        })
      : Promise.resolve([] as IssueRow[]),
    eventTicketIds.length
      ? prisma.ticket.findMany({ where: { AND: [{ id: { in: eventTicketIds } }, ticketAccessWhere(access)] }, select: { id: true } })
      : Promise.resolve([] as { id: string }[]),
    accessibleBoardIds(viewer.id, viewer.role),
  ]);
  const visibleEventIds = new Set(visibleEvents.map((t) => t.id));

  const issueView = (t: IssueRow, key = issueKey(t.board.key, t.number)): Extract<RelatedIssue, { restricted: false }> => ({
    restricted: false,
    id: t.id,
    key,
    title: t.title,
    type: t.type,
    priority: t.priority,
    status: t.column,
    assignee: t.assignee,
    href: ticketHref(t, boardIds),
  });
  const byKey = new Map<string, Extract<RelatedIssue, { restricted: false }>>();
  for (const { key, p } of parsed) {
    const t = bestKeyMatch(byKeyRows, p);
    if (t) byKey.set(key, issueView(t, key));
  }

  return rows.map((r): ChatMessage => {
    const deleted = !!r.deletedAt;
    const grouped = new Map<string, { count: number; mine: boolean; names: string[] }>();
    if (!deleted) {
      for (const x of r.reactions) {
        const g = grouped.get(x.emoji) ?? { count: 0, mine: false, names: [] };
        g.count++;
        if (x.userId === viewer.id) g.mine = true;
        if (g.names.length < 10) g.names.push(x.userId === viewer.id ? "You" : x.user.displayName);
        grouped.set(x.emoji, g);
      }
    }
    const t = r.ticket;
    return {
      id: r.id,
      channelId: r.channelId,
      kind: r.kind,
      author: r.author ? toUser(r.author) : null,
      body: deleted ? "" : r.body,
      deleted,
      parentId: r.parentId,
      replyCount: r.replyCount,
      lastReplyAt: r.lastReplyAt?.toISOString() ?? null,
      replyUsers: repliersOf.get(r.id) ?? [],
      reactions: [...grouped].map(([emoji, g]) => ({ emoji, ...g })),
      issue: deleted || !t ? null : visibleEventIds.has(t.id) ? issueView(t) : { restricted: true, key: issueKey(t.board.key, t.number) },
      issues: deleted ? [] : (keysByMessage.get(r.id) ?? []).flatMap((k) => (byKey.has(k) ? [byKey.get(k)!] : [])).slice(0, 3),
      editedAt: r.editedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  });
}

/* ─────────────────────────── one conversation ─────────────────────────── */

/** What the conversation header needs, and who can be @mentioned there. */
export async function conversationInfo(
  access: { id: string; member: boolean; archivedAt: Date | null; createdById: string | null; kind: "PUBLIC" | "PRIVATE" | "DM" },
  viewer: ChatViewer,
): Promise<{
  channel: {
    id: string;
    kind: "PUBLIC" | "PRIVATE" | "DM";
    name: string | null;
    label: string;
    topic: string | null;
    isDefault: boolean;
    archived: boolean;
    member: boolean;
    memberCount: number;
    dmUsers: ChatUser[];
    canManage: boolean;
  };
  mentionable: ChatUser[];
  /** When the viewer last read it; null for someone who isn't a member. */
  lastReadAt: string | null;
}> {
  const c = await prisma.channel.findUniqueOrThrow({
    where: { id: access.id },
    select: { id: true, kind: true, name: true, topic: true, isDefault: true, dmKey: true, _count: { select: { members: true } }, members: { where: { userId: viewer.id }, select: { lastReadAt: true } } },
  });
  const members =
    c.kind === "PUBLIC"
      ? []
      : await prisma.channelMember.findMany({
          where: { channelId: c.id, user: { isActive: true } },
          select: { user: { select: userSelect } },
          take: 1000,
        });
  const people = c.kind === "PUBLIC" ? await prisma.user.findMany({ where: { isActive: true }, select: userSelect, orderBy: { displayName: "asc" }, take: 1000 }) : members.map((m) => m.user);
  const dmUsers = c.dmKey
    ? await prisma.user.findMany({ where: { id: { in: dmMembersOf(c.dmKey).filter((id) => id !== viewer.id) } }, select: userSelect })
    : [];
  return {
    channel: {
      id: c.id,
      kind: c.kind,
      name: c.name,
      label: c.kind === "DM" ? peopleLabel(dmUsers.map((u) => u.displayName)) : (c.name ?? ""),
      topic: c.topic,
      isDefault: c.isDefault,
      archived: !!access.archivedAt,
      member: access.member,
      memberCount: c._count.members,
      dmUsers: dmUsers.map(toUser),
      canManage: c.kind !== "DM" && (viewer.role === "ADMIN" || access.createdById === viewer.id),
    },
    mentionable: people.filter((u) => u.id !== viewer.id).map(toUser),
    lastReadAt: c.members[0]?.lastReadAt.toISOString() ?? null,
  };
}
