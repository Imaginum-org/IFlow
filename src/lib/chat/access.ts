/**
 * Who may read and write a chat channel.
 *
 *  - PUBLIC channels: everyone in the company can read them and join; only members post.
 *  - PRIVATE channels and direct messages: members only, for reading too. A channel a
 *    person may not read is treated as missing (never "forbidden"), so ids don't confirm
 *    that a private channel exists.
 *  - Archived channels can be read but not written to.
 *  - Managing a channel (rename, link a project, remove people, archive): its creator or an Admin.
 *
 * The scoped Prisma client already limits every query to the signed-in company.
 */
import type { Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type ChatViewer = { id: string; role: Role; displayName: string };

export function channelReadWhere(userId: string): Prisma.ChannelWhereInput {
  return { OR: [{ kind: "PUBLIC" }, { members: { some: { userId } } }] };
}

export class ChatAccessError extends Error {}

const channelAccessSelect = {
  id: true,
  kind: true,
  name: true,
  isDefault: true,
  archivedAt: true,
  createdById: true,
  dmKey: true,
  projectId: true,
} as const;

export type AccessibleChannel = Prisma.ChannelGetPayload<{ select: typeof channelAccessSelect }> & { member: boolean };

/** The channel if the viewer may read it, with whether they're a member; null otherwise. */
export async function readableChannel(channelId: unknown, viewer: Pick<ChatViewer, "id">): Promise<AccessibleChannel | null> {
  if (typeof channelId !== "string" || !/^[a-z0-9]{10,40}$/i.test(channelId)) return null;
  const channel = await prisma.channel.findFirst({
    where: { AND: [{ id: channelId }, channelReadWhere(viewer.id)] },
    select: { ...channelAccessSelect, members: { where: { userId: viewer.id }, select: { id: true } } },
  });
  if (!channel) return null;
  const { members, ...rest } = channel;
  return { ...rest, member: members.length > 0 };
}

/** The channel if the viewer may post in it (a member, not archived); throws a message for the user otherwise. */
export async function writableChannel(channelId: unknown, viewer: Pick<ChatViewer, "id">): Promise<AccessibleChannel> {
  const channel = await readableChannel(channelId, viewer);
  if (!channel) throw new ChatAccessError("Channel not found");
  if (channel.archivedAt) throw new ChatAccessError("This channel is archived");
  if (!channel.member) throw new ChatAccessError("Join the channel to post in it");
  return channel;
}

export function canManageChannel(channel: { kind: string; createdById: string | null }, viewer: Pick<ChatViewer, "id" | "role">): boolean {
  if (channel.kind === "DM") return false;
  return viewer.role === "ADMIN" || channel.createdById === viewer.id;
}

/** Ids of the people who should hear about activity in a channel: its members (active accounts). */
export async function channelMemberIds(channelId: string): Promise<string[]> {
  const rows = await prisma.channelMember.findMany({
    where: { channelId, user: { isActive: true } },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}
