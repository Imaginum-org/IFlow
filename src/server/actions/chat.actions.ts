"use server";

import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { log } from "@/lib/log";
import { rateLimit } from "@/lib/rate-limit";
import { assertTicketAccess, BoardAccessError, viewerOf } from "@/lib/authz/boards";
import { ChatAccessError, canManageChannel, channelMemberIds, readableChannel, writableChannel, type ChatViewer } from "@/lib/chat/access";
import { channelNameProblem, dmKeyOf, dmMembersOf, isChatEmoji, mentionsEveryone, normalizeChannelName, peopleLabel } from "@/lib/chat/rules";
import { messageSelect, serializeMessages } from "@/lib/chat/service";
import { notifyChatMentions, notifyThreadReply } from "@/lib/chat/notify";
import { pushChat } from "@/lib/chat/push";
import { hasTool, toolOffMessage } from "@/lib/tools";
import { peopleWithoutTool } from "@/lib/authz/tools";
import type { ChatChannelDetail, ChatMessage } from "@/lib/chat/types";
import * as v from "@/lib/validators/chat";

type Result<T> = { success: true; data: T } | { success: false; error: string };
type Me = ChatViewer & { orgId: string };

async function me(): Promise<Me | null> {
  const session = await auth();
  if (!session?.user?.id) return null;
  if (!hasTool(session.user, "chat")) throw new ChatAccessError(toolOffMessage("chat"));
  return { id: session.user.id, role: session.user.role, displayName: session.user.displayName, orgId: session.user.orgId };
}

const UNAUTHORIZED = { success: false as const, error: "Unauthorized" };
const firstError = (e: { errors: { message: string }[] }) => ({ success: false as const, error: e.errors[0]?.message ?? "Invalid input" });

function fail(error: unknown, event: string, fallback: string): { success: false; error: string } {
  if (error instanceof ChatAccessError) return { success: false, error: error.message };
  log.error(event, { error });
  return { success: false, error: fallback };
}

async function limited(key: string, max: number, windowMs: number): Promise<boolean> {
  return !(await rateLimit(key, max, windowMs)).ok;
}

/* ─────────────────────────── channels ─────────────────────────── */

/** Anyone in the company can start a channel. Public channels are open to everyone; private ones to the people added. */
export async function createChannel(input: unknown): Promise<Result<{ id: string; name: string }>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.createChannelSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    if (await limited(`chat:channel:${user.id}`, 20, 60 * 60_000)) return { success: false, error: "Too many new channels in an hour. Try again later." };
    const name = normalizeChannelName(parsed.data.name);
    const problem = channelNameProblem(name);
    if (problem) return { success: false, error: problem };

    const wanted = [...new Set([user.id, ...(parsed.data.memberIds ?? [])])];
    const active = await prisma.user.findMany({ where: { id: { in: wanted }, isActive: true }, select: { id: true } });
    try {
      const channel = await prisma.channel.create({
        data: {
          kind: parsed.data.kind,
          name,
          topic: parsed.data.topic?.trim() || null,
          createdById: user.id,
          members: { create: active.map((u) => ({ userId: u.id })) },
        },
        select: { id: true },
      });
      pushChat(user.orgId, active.map((u) => u.id), { t: "chan", c: channel.id }, user.id);
      return { success: true, data: { id: channel.id, name } };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { success: false, error: `There's already a channel called #${name}` };
      throw e;
    }
  } catch (error) {
    return fail(error, "chat.create_channel_failed", "Couldn't create the channel");
  }
}

/** Rename or link a project (creator or Admin); any member can change the topic. */
export async function updateChannel(input: unknown): Promise<Result<{ id: string }>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.updateChannelSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const channel = await writableChannel(parsed.data.channelId, user);
    if (channel.kind === "DM") return { success: false, error: "Direct messages don't have settings" };
    const manage = canManageChannel(channel, user);
    const data: Prisma.ChannelUpdateInput = {};

    if (parsed.data.name !== undefined) {
      const name = normalizeChannelName(parsed.data.name);
      if (name !== channel.name) {
        if (!manage) return { success: false, error: "Only the channel's creator or an admin can rename it" };
        if (channel.isDefault) return { success: false, error: `#${channel.name} can't be renamed` };
        const problem = channelNameProblem(name);
        if (problem) return { success: false, error: problem };
        data.name = name;
      }
    }
    if (parsed.data.topic !== undefined) data.topic = parsed.data.topic?.trim() || null;
    if (parsed.data.projectId !== undefined && parsed.data.projectId !== channel.projectId) {
      if (!manage) return { success: false, error: "Only the channel's creator or an admin can change where issue updates come from" };
      if (parsed.data.projectId) {
        const project = await prisma.project.findFirst({ where: { id: parsed.data.projectId }, select: { id: true } });
        if (!project) return { success: false, error: "Project not found" };
        data.project = { connect: { id: project.id } };
      } else {
        data.project = { disconnect: true };
      }
    }
    try {
      await prisma.channel.update({ where: { id: channel.id }, data });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { success: false, error: "There's already a channel with that name" };
      throw e;
    }
    pushChat(user.orgId, await channelMemberIds(channel.id), { t: "chan", c: channel.id }, user.id);
    return { success: true, data: { id: channel.id } };
  } catch (error) {
    return fail(error, "chat.update_channel_failed", "Couldn't save the channel");
  }
}

export async function setChannelArchived(input: { channelId: string; archived: boolean }): Promise<Result<{ id: string }>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.channelIdSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const channel = await readableChannel(parsed.data.channelId, user);
    if (!channel) return { success: false, error: "Channel not found" };
    if (channel.kind === "DM" || channel.isDefault) return { success: false, error: "This conversation can't be archived" };
    if (!canManageChannel(channel, user)) return { success: false, error: "Only the channel's creator or an admin can archive it" };
    await prisma.channel.update({ where: { id: channel.id }, data: { archivedAt: input.archived ? new Date() : null } });
    pushChat(user.orgId, await channelMemberIds(channel.id), { t: "chan", c: channel.id }, user.id);
    return { success: true, data: { id: channel.id } };
  } catch (error) {
    return fail(error, "chat.archive_failed", "Couldn't archive the channel");
  }
}

export async function joinChannel(input: unknown): Promise<Result<{ id: string }>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.channelIdSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const channel = await readableChannel(parsed.data.channelId, user);
    if (!channel || channel.kind !== "PUBLIC") return { success: false, error: "Channel not found" };
    if (channel.archivedAt) return { success: false, error: "This channel is archived" };
    await prisma.channelMember.createMany({ data: [{ channelId: channel.id, userId: user.id }], skipDuplicates: true });
    return { success: true, data: { id: channel.id } };
  } catch (error) {
    return fail(error, "chat.join_failed", "Couldn't join the channel");
  }
}

export async function leaveChannel(input: unknown): Promise<Result<{ id: string }>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.channelIdSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const channel = await readableChannel(parsed.data.channelId, user);
    if (!channel || !channel.member) return { success: false, error: "You're not in this channel" };
    if (channel.isDefault) return { success: false, error: `Everyone stays in #${channel.name}` };
    if (channel.kind === "DM") return { success: false, error: "Direct messages can't be left" };
    if (channel.kind === "PRIVATE") {
      const others = await prisma.channelMember.count({ where: { channelId: channel.id, userId: { not: user.id }, user: { isActive: true } } });
      if (others === 0) return { success: false, error: "You're the last member. Archive the channel instead." };
    }
    await prisma.channelMember.deleteMany({ where: { channelId: channel.id, userId: user.id } });
    return { success: true, data: { id: channel.id } };
  } catch (error) {
    return fail(error, "chat.leave_failed", "Couldn't leave the channel");
  }
}

/** Members add people to channels (not to #general, where everyone already is, and not to DMs). */
export async function addChannelMembers(input: unknown): Promise<Result<{ added: number }>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.channelMembersSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const channel = await writableChannel(parsed.data.channelId, user);
    if (channel.kind === "DM") return { success: false, error: "Start a new direct message to include more people" };
    if (channel.isDefault) return { success: false, error: "Everyone is already in this channel" };
    const people = await prisma.user.findMany({ where: { id: { in: parsed.data.userIds }, isActive: true }, select: { id: true } });
    if (people.length !== new Set(parsed.data.userIds).size) return { success: false, error: "One or more people aren't active members" };
    const res = await prisma.channelMember.createMany({ data: people.map((p) => ({ channelId: channel.id, userId: p.id })), skipDuplicates: true });
    pushChat(user.orgId, people.map((p) => p.id), { t: "chan", c: channel.id }, user.id);
    return { success: true, data: { added: res.count } };
  } catch (error) {
    return fail(error, "chat.add_members_failed", "Couldn't add people");
  }
}

export async function removeChannelMember(input: unknown): Promise<Result<{ id: string }>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.removeMemberSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const channel = await readableChannel(parsed.data.channelId, user);
    if (!channel) return { success: false, error: "Channel not found" };
    if (channel.kind === "DM" || channel.isDefault) return { success: false, error: "People can't be removed from this conversation" };
    if (!canManageChannel(channel, user)) return { success: false, error: "Only the channel's creator or an admin can remove people" };
    if (parsed.data.userId === user.id) return { success: false, error: "Use Leave channel instead" };
    await prisma.channelMember.deleteMany({ where: { channelId: channel.id, userId: parsed.data.userId } });
    pushChat(user.orgId, [parsed.data.userId], { t: "chan", c: channel.id });
    return { success: true, data: { id: channel.id } };
  } catch (error) {
    return fail(error, "chat.remove_member_failed", "Couldn't remove them");
  }
}

/** One conversation per group of people (2 to 8, you included; or just you, for notes). */
export async function openDirectMessage(input: unknown): Promise<Result<{ id: string }>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.openDmSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const others = [...new Set(parsed.data.userIds)].filter((id) => id !== user.id);
    const found = others.length ? await prisma.user.findMany({ where: { id: { in: others }, isActive: true }, select: { id: true } }) : [];
    if (found.length !== others.length) return { success: false, error: "One or more people aren't active members" };
    const ids = [user.id, ...others];
    const dmKey = dmKeyOf(ids);
    const existing = await prisma.channel.findFirst({ where: { dmKey }, select: { id: true } });
    if (existing) return { success: true, data: existing };
    const [without] = await peopleWithoutTool("chat", others);
    if (without) return { success: false, error: `${without.displayName} doesn't have Chat, so they wouldn't see your message. An admin can turn it on for them.` };
    if (await limited(`chat:dm:${user.id}`, 60, 60 * 60_000)) return { success: false, error: "Too many new conversations in an hour. Try again later." };
    try {
      const channel = await prisma.channel.create({
        data: { kind: "DM", dmKey, createdById: user.id, members: { create: ids.map((userId) => ({ userId })) } },
        select: { id: true },
      });
      return { success: true, data: channel };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        const again = await prisma.channel.findFirst({ where: { dmKey }, select: { id: true } });
        if (again) return { success: true, data: again };
      }
      throw e;
    }
  } catch (error) {
    return fail(error, "chat.open_dm_failed", "Couldn't open the conversation");
  }
}

/** Members, settings and permissions of one channel (for its details panel). */
export async function getChannelDetails(input: unknown): Promise<Result<ChatChannelDetail>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.channelIdSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const access = await readableChannel(parsed.data.channelId, user);
    if (!access) return { success: false, error: "Channel not found" };
    const c = await prisma.channel.findUniqueOrThrow({
      where: { id: access.id },
      select: {
        id: true,
        kind: true,
        name: true,
        topic: true,
        isDefault: true,
        projectId: true,
        project: { select: { name: true } },
        dmKey: true,
        createdById: true,
        archivedAt: true,
        lastMessageAt: true,
        members: {
          select: { user: { select: { id: true, displayName: true, avatarColor: true, username: true, isActive: true } } },
          orderBy: { joinedAt: "asc" },
          take: 500,
        },
        _count: { select: { members: true } },
      },
    });
    const members = c.members.map((m) => ({ ...m.user, avatarColor: m.user.avatarColor ?? "#0B6A80" }));
    const dmUsers = c.dmKey ? members.filter((m) => m.id !== user.id && dmMembersOf(c.dmKey!).includes(m.id)) : [];
    return {
      success: true,
      data: {
        id: c.id,
        kind: c.kind,
        name: c.name,
        label: c.kind === "DM" ? peopleLabel(dmUsers.map((u) => u.displayName)) : (c.name ?? ""),
        topic: c.topic,
        isDefault: c.isDefault,
        archived: !!c.archivedAt,
        projectId: c.projectId,
        projectName: c.project?.name ?? null,
        dmUsers,
        unread: false,
        member: access.member,
        memberCount: c._count.members,
        lastMessageAt: c.lastMessageAt.toISOString(),
        createdById: c.createdById,
        canManage: canManageChannel(c, user),
        members: members.filter((m) => m.isActive),
      },
    };
  } catch (error) {
    return fail(error, "chat.details_failed", "Couldn't load the channel");
  }
}

/** Public channels anyone can join, with whether the viewer is in them. */
export async function browseChannels(): Promise<Result<{ id: string; name: string; topic: string | null; memberCount: number; member: boolean }[]>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const rows = await prisma.channel.findMany({
      where: { kind: "PUBLIC", archivedAt: null },
      select: { id: true, name: true, topic: true, _count: { select: { members: true } }, members: { where: { userId: user.id }, select: { id: true } } },
      orderBy: { name: "asc" },
      take: 500,
    });
    return {
      success: true,
      data: rows.map((r) => ({ id: r.id, name: r.name ?? "", topic: r.topic, memberCount: r._count.members, member: r.members.length > 0 })),
    };
  } catch (error) {
    return fail(error, "chat.browse_failed", "Couldn't load channels");
  }
}

/* ─────────────────────────── messages ─────────────────────────── */

export async function sendMessage(input: unknown): Promise<Result<ChatMessage>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.sendMessageSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    if (await limited(`chat:send:${user.id}`, 60, 60_000)) return { success: false, error: "You're sending messages too fast. Wait a moment." };
    const channel = await writableChannel(parsed.data.channelId, user);

    if (channel.kind !== "DM" && mentionsEveryone(parsed.data.body) && (await limited(`chat:everyone:${user.id}`, 10, 60 * 60_000))) {
      return { success: false, error: "You've notified everyone 10 times this hour. Send it without @channel, or try later." };
    }

    let rootId: string | null = null;
    if (parsed.data.parentId) {
      const parent = await prisma.message.findFirst({ where: { id: parsed.data.parentId, channelId: channel.id }, select: { id: true, parentId: true } });
      if (!parent) return { success: false, error: "That message isn't in this channel" };
      rootId = parent.parentId ?? parent.id; // a reply to a reply joins the same thread
    }

    const now = new Date();
    const created = await prisma.$transaction(async (tx) => {
      const message = await tx.message.create({
        data: { channelId: channel.id, authorId: user.id, parentId: rootId, body: parsed.data.body, createdAt: now },
        select: messageSelect,
      });
      if (rootId) {
        await tx.message.update({ where: { id: rootId }, data: { replyCount: { increment: 1 }, lastReplyAt: now } });
      } else {
        await tx.channel.update({ where: { id: channel.id }, data: { lastMessageAt: now } });
        await tx.channelMember.updateMany({ where: { channelId: channel.id, userId: user.id }, data: { lastReadAt: now } });
      }
      return message;
    });

    const info = { id: channel.id, kind: channel.kind, name: channel.name };
    const mentioned = await notifyChatMentions({ channel: info, messageId: created.id, threadId: rootId, body: parsed.data.body, actor: user });
    if (rootId) await notifyThreadReply({ channel: info, rootId, messageId: created.id, body: parsed.data.body, actor: user, skip: mentioned });

    pushChat(
      user.orgId,
      await channelMemberIds(channel.id),
      {
        t: "msg",
        c: channel.id,
        m: created.id,
        ...(rootId ? { p: rootId } : {}),
        ...(channel.kind === "DM" && !rootId ? { dm: "1", n: user.displayName.slice(0, 60) } : {}),
      },
      user.id,
    );
    const [message] = await serializeMessages([created], user);
    return { success: true, data: message! };
  } catch (error) {
    return fail(error, "chat.send_failed", "Couldn't send the message");
  }
}

export async function editMessage(input: unknown): Promise<Result<ChatMessage>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.editMessageSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const message = await prisma.message.findFirst({
      where: { id: parsed.data.messageId, authorId: user.id, deletedAt: null, kind: "USER" },
      select: { id: true, channelId: true, parentId: true },
    });
    if (!message) return { success: false, error: "You can only edit your own messages" };
    await writableChannel(message.channelId, user);
    const updated = await prisma.message.update({
      where: { id: message.id },
      data: { body: parsed.data.body, editedAt: new Date() },
      select: messageSelect,
    });
    pushChat(user.orgId, await channelMemberIds(message.channelId), { t: "msg", c: message.channelId, m: message.id, ...(message.parentId ? { p: message.parentId } : {}) }, user.id);
    const [out] = await serializeMessages([updated], user);
    return { success: true, data: out! };
  } catch (error) {
    return fail(error, "chat.edit_failed", "Couldn't save the message");
  }
}

/** The author, an Admin, or the channel's creator can delete a message. The text is erased, not kept. */
export async function deleteMessage(input: unknown): Promise<Result<{ id: string }>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.messageIdSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const message = await prisma.message.findFirst({
      where: { id: parsed.data.messageId, deletedAt: null },
      select: { id: true, channelId: true, parentId: true, authorId: true },
    });
    const channel = message ? await readableChannel(message.channelId, user) : null;
    if (!message || !channel) return { success: false, error: "Message not found" };
    if (message.authorId !== user.id && !canManageChannel(channel, user)) return { success: false, error: "You can only delete your own messages" };
    await prisma.$transaction(async (tx) => {
      await tx.messageReaction.deleteMany({ where: { messageId: message.id } });
      await tx.message.update({ where: { id: message.id }, data: { deletedAt: new Date(), body: "" } });
      if (message.parentId) {
        await tx.message.updateMany({ where: { id: message.parentId, replyCount: { gt: 0 } }, data: { replyCount: { decrement: 1 } } });
      }
    });
    pushChat(user.orgId, await channelMemberIds(message.channelId), { t: "msg", c: message.channelId, m: message.id, ...(message.parentId ? { p: message.parentId } : {}) }, user.id);
    return { success: true, data: { id: message.id } };
  } catch (error) {
    return fail(error, "chat.delete_failed", "Couldn't delete the message");
  }
}

export async function toggleReaction(input: unknown): Promise<Result<ChatMessage>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.reactionSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    if (!isChatEmoji(parsed.data.emoji)) return { success: false, error: "That reaction isn't available" };
    if (await limited(`chat:react:${user.id}`, 120, 60_000)) return { success: false, error: "Slow down a little" };
    const message = await prisma.message.findFirst({
      where: { id: parsed.data.messageId, deletedAt: null },
      select: { id: true, channelId: true, parentId: true },
    });
    if (!message) return { success: false, error: "Message not found" };
    await writableChannel(message.channelId, user);
    const existing = await prisma.messageReaction.findFirst({ where: { messageId: message.id, userId: user.id, emoji: parsed.data.emoji }, select: { id: true } });
    if (existing) {
      await prisma.messageReaction.deleteMany({ where: { id: existing.id } });
    } else {
      const kinds = await prisma.messageReaction.findMany({ where: { messageId: message.id }, distinct: ["emoji"], select: { emoji: true } });
      if (kinds.length >= 20 && !kinds.some((k) => k.emoji === parsed.data.emoji)) return { success: false, error: "This message has enough different reactions" };
      try {
        await prisma.messageReaction.create({ data: { messageId: message.id, userId: user.id, emoji: parsed.data.emoji } });
      } catch (e) {
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e; // double click
      }
    }
    const updated = await prisma.message.update({ where: { id: message.id }, data: { updatedAt: new Date() }, select: messageSelect });
    pushChat(user.orgId, await channelMemberIds(message.channelId), { t: "msg", c: message.channelId, m: message.id, ...(message.parentId ? { p: message.parentId } : {}) }, user.id);
    const [out] = await serializeMessages([updated], user);
    return { success: true, data: out! };
  } catch (error) {
    return fail(error, "chat.reaction_failed", "Couldn't add the reaction");
  }
}

export async function markChannelRead(input: unknown): Promise<Result<{ id: string }>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.channelIdSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    await prisma.channelMember.updateMany({ where: { channelId: parsed.data.channelId, userId: user.id }, data: { lastReadAt: new Date() } });
    return { success: true, data: { id: parsed.data.channelId } };
  } catch (error) {
    return fail(error, "chat.mark_read_failed", "Couldn't update");
  }
}

/** Makes the conversation unread again for the viewer, starting at one of its top-level messages. */
export async function markUnreadFrom(input: unknown): Promise<Result<{ lastReadAt: string }>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.messageIdSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const message = await prisma.message.findFirst({ where: { id: parsed.data.messageId, parentId: null }, select: { channelId: true, createdAt: true } });
    const channel = message ? await readableChannel(message.channelId, user) : null;
    if (!message || !channel?.member) return { success: false, error: "Message not found" };
    const lastReadAt = new Date(message.createdAt.getTime() - 1);
    await prisma.channelMember.updateMany({ where: { channelId: channel.id, userId: user.id }, data: { lastReadAt } });
    return { success: true, data: { lastReadAt: lastReadAt.toISOString() } };
  } catch (error) {
    return fail(error, "chat.mark_unread_failed", "Couldn't mark it unread");
  }
}

/** "Asha is typing…" for the other members (only when the realtime service is set up). */
export async function sendTyping(input: unknown): Promise<Result<null>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.channelIdSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    if (await limited(`chat:typing:${user.id}`, 30, 60_000)) return { success: true, data: null };
    const channel = await writableChannel(parsed.data.channelId, user);
    pushChat(user.orgId, await channelMemberIds(channel.id), { t: "typing", c: channel.id, u: user.id, n: user.displayName.slice(0, 60) }, user.id);
    return { success: true, data: null };
  } catch (error) {
    return fail(error, "chat.typing_failed", "Couldn't update");
  }
}

/**
 * After an issue is created from a message: a note in the message's thread links them
 * ("created DEV-42 from this message"). The caller must be able to open the issue.
 */
export async function linkIssueToMessage(input: unknown): Promise<Result<{ id: string }>> {
  try {
    const user = await me();
    if (!user) return UNAUTHORIZED;
    const parsed = v.issueFromMessageSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const message = await prisma.message.findFirst({ where: { id: parsed.data.messageId, deletedAt: null }, select: { id: true, channelId: true, parentId: true } });
    if (!message) return { success: false, error: "Message not found" };
    const channel = await writableChannel(message.channelId, user);
    await assertTicketAccess(viewerOf(user), parsed.data.ticketId);
    const rootId = message.parentId ?? message.id;
    const now = new Date();
    const note = await prisma.$transaction(async (tx) => {
      const n = await tx.message.create({
        data: { channelId: channel.id, kind: "ISSUE_EVENT", authorId: user.id, parentId: rootId, ticketId: parsed.data.ticketId, body: "created an issue from this conversation", createdAt: now },
        select: { id: true },
      });
      await tx.message.update({ where: { id: rootId }, data: { replyCount: { increment: 1 }, lastReplyAt: now } });
      return n;
    });
    pushChat(user.orgId, await channelMemberIds(channel.id), { t: "msg", c: channel.id, m: note.id, p: rootId }, user.id);
    return { success: true, data: { id: note.id } };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: "Issue not found" };
    return fail(error, "chat.link_issue_failed", "Couldn't link the issue");
  }
}
