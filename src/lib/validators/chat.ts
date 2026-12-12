import { z } from "zod";
import { MAX_DM_PEOPLE, MAX_MESSAGE_LENGTH, MAX_TOPIC_LENGTH } from "@/lib/chat/rules";

const id = z.string().regex(/^[a-z0-9]{10,40}$/i, "Invalid id");
const body = z
  .string()
  .max(MAX_MESSAGE_LENGTH, `Messages can be at most ${MAX_MESSAGE_LENGTH} characters`)
  .transform((s) => s.replace(/\r\n/g, "\n").trim())
  .refine((s) => s.length > 0, "Write a message first");

export const createChannelSchema = z.object({
  name: z.string().max(80),
  kind: z.enum(["PUBLIC", "PRIVATE"]),
  topic: z.string().max(MAX_TOPIC_LENGTH).optional().nullable(),
  memberIds: z.array(id).max(200).optional(),
});

export const updateChannelSchema = z.object({
  channelId: id,
  name: z.string().max(80).optional(),
  topic: z.string().max(MAX_TOPIC_LENGTH).optional().nullable(),
  projectId: id.optional().nullable(),
});

export const channelIdSchema = z.object({ channelId: id });
export const channelMembersSchema = z.object({ channelId: id, userIds: z.array(id).min(1).max(200) });
export const removeMemberSchema = z.object({ channelId: id, userId: id });
export const openDmSchema = z.object({ userIds: z.array(id).min(1).max(MAX_DM_PEOPLE - 1) });

export const sendMessageSchema = z.object({ channelId: id, body, parentId: id.optional().nullable() });
export const editMessageSchema = z.object({ messageId: id, body });
export const messageIdSchema = z.object({ messageId: id });
export const reactionSchema = z.object({ messageId: id, emoji: z.string().min(1).max(16) });
export const issueFromMessageSchema = z.object({ messageId: id, ticketId: id });
