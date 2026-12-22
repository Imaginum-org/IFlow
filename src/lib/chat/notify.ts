/**
 * Chat → the notification bell, and issue activity → project channels.
 * Everything here is fail-soft: a notification problem never stops a message from being sent.
 */
import { prisma } from "@/lib/prisma";
import { extractMentionedUserIds } from "@/lib/mentions";
import { previewText } from "@/lib/notify";
import { log } from "@/lib/log";
import { EVERYONE_HANDLES, mentionsEveryone } from "./rules";
import { pushChat } from "./push";

export const CHAT_MENTION = "CHAT_MENTION";
export const CHAT_REPLY = "CHAT_REPLY";
const COALESCE_MS = 10 * 60 * 1000;

type ChannelInfo = { id: string; kind: "PUBLIC" | "PRIVATE" | "DM"; name: string | null };

const where = (c: ChannelInfo) => (c.kind === "DM" ? "a direct message" : `#${c.name}`);
export const messageLink = (channelId: string, messageId: string, threadId?: string | null) =>
  threadId ? `/chat/${channelId}?thread=${threadId}&m=${messageId}` : `/chat/${channelId}?m=${messageId}`;

/**
 * People @mentioned in a message who can read the channel (anyone active for a public
 * channel, members otherwise), and all its members for @channel. Returns their ids so reply notices can skip them.
 */
export async function notifyChatMentions(args: {
  channel: ChannelInfo;
  messageId: string;
  threadId: string | null;
  body: string;
  actor: { id: string; displayName: string };
}): Promise<string[]> {
  try {
    if (!/@[a-z0-9_]{3,20}/i.test(args.body)) return [];
    const candidates = await prisma.user.findMany({
      where: {
        isActive: true,
        ...(args.channel.kind === "PUBLIC" ? {} : { channelMemberships: { some: { channelId: args.channel.id } } }),
      },
      select: { id: true, username: true, displayName: true },
    });
    const named = extractMentionedUserIds(args.body, candidates, args.actor.id);
    // Someone's own username wins over the group name.
    const taken = candidates.some((u) => (EVERYONE_HANDLES as readonly string[]).includes(u.username?.toLowerCase() ?? ""));
    const all = args.channel.kind !== "DM" && !taken && mentionsEveryone(args.body);
    const members = all
      ? await prisma.channelMember.findMany({ where: { channelId: args.channel.id, userId: { not: args.actor.id }, user: { isActive: true } }, select: { userId: true } })
      : [];
    const ids = [...new Set([...named, ...members.map((m) => m.userId)])];
    if (ids.length === 0) return [];
    await prisma.notification.createMany({
      data: ids.map((userId) => ({
        userId,
        actorId: args.actor.id,
        type: CHAT_MENTION,
        title: `${args.actor.displayName} mentioned ${named.includes(userId) ? "you" : "everyone"} in ${where(args.channel)}`,
        body: previewText(args.body, 200),
        link: messageLink(args.channel.id, args.messageId, args.threadId),
      })),
    });
    return ids;
  } catch (error) {
    log.error("chat.mention_notify_failed", { error, messageId: args.messageId });
    return [];
  }
}

/**
 * A reply in a thread: tell the person who started it and everyone who replied before
 * (still able to read the channel), except the author and anyone just @mentioned.
 * One unread notice per thread and person within 10 minutes, updated in place.
 */
export async function notifyThreadReply(args: {
  channel: ChannelInfo;
  rootId: string;
  messageId: string;
  body: string;
  actor: { id: string; displayName: string };
  skip: string[];
}): Promise<void> {
  try {
    const [root, repliers] = await Promise.all([
      prisma.message.findUnique({ where: { id: args.rootId }, select: { authorId: true } }),
      prisma.message.findMany({
        where: { parentId: args.rootId, authorId: { not: null } },
        distinct: ["authorId"],
        select: { authorId: true },
      }),
    ]);
    const skip = new Set([args.actor.id, ...args.skip]);
    const wanted = [...new Set([root?.authorId, ...repliers.map((r) => r.authorId)])].filter((id): id is string => !!id && !skip.has(id));
    if (wanted.length === 0) return;
    const allowed = await prisma.user.findMany({
      where: {
        id: { in: wanted },
        isActive: true,
        ...(args.channel.kind === "PUBLIC" ? {} : { channelMemberships: { some: { channelId: args.channel.id } } }),
      },
      select: { id: true },
    });
    const link = `/chat/${args.channel.id}?thread=${args.rootId}`;
    const title = `${args.actor.displayName} replied in a thread in ${where(args.channel)}`;
    const body = previewText(args.body, 200);
    const since = new Date(Date.now() - COALESCE_MS);
    for (const { id: userId } of allowed) {
      const recent = await prisma.notification.findFirst({
        where: { userId, type: CHAT_REPLY, link, isRead: false, createdAt: { gte: since } },
        select: { id: true },
      });
      if (recent) {
        await prisma.notification.update({ where: { id: recent.id }, data: { title, body, actorId: args.actor.id, createdAt: new Date() } });
      } else {
        await prisma.notification.create({ data: { userId, actorId: args.actor.id, type: CHAT_REPLY, title, body, link } });
      }
    }
  } catch (error) {
    log.error("chat.reply_notify_failed", { error, messageId: args.messageId });
  }
}

/**
 * Issue activity → the project's channels ("Asha moved DEV-42 to Done"). The message stores
 * the issue's id; each reader sees its title only if they may open the issue.
 */
export async function postIssueEvent(args: {
  orgId: string;
  ticketId: string;
  /** null: an integration posted it; the chat shows "GitHub" as the author. */
  actorId: string | null;
  text: string;
}): Promise<void> {
  try {
    const ticket = await prisma.ticket.findUnique({
      where: { id: args.ticketId },
      select: { id: true, number: true, board: { select: { key: true, projectId: true } } },
    });
    if (!ticket) return;
    const channels = await prisma.channel.findMany({
      where: { projectId: ticket.board.projectId, archivedAt: null, kind: { not: "DM" } },
      select: { id: true },
      take: 10,
    });
    for (const channel of channels) {
      const message = await prisma.message.create({
        data: {
          channelId: channel.id,
          kind: "ISSUE_EVENT",
          authorId: args.actorId,
          ticketId: ticket.id,
          body: args.text.slice(0, 200),
        },
        select: { id: true, createdAt: true },
      });
      await prisma.channel.update({ where: { id: channel.id }, data: { lastMessageAt: message.createdAt } });
      const members = await prisma.channelMember.findMany({ where: { channelId: channel.id, user: { isActive: true } }, select: { userId: true } });
      pushChat(args.orgId, members.map((m) => m.userId), { t: "msg", c: channel.id, m: message.id });
    }
  } catch (error) {
    log.error("chat.issue_event_failed", { error, ticketId: args.ticketId });
  }
}

