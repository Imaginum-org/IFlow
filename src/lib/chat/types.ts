/**
 * What the chat API sends to the browser. Types only, so client components can import them.
 */
import type { RelatedIssue } from "@/lib/board/relations";

export type ChatUser = { id: string; displayName: string; avatarColor: string; username?: string };

export type ChatReaction = { emoji: string; count: number; mine: boolean; names: string[] };

export type ChatMessage = {
  id: string;
  channelId: string;
  kind: "USER" | "ISSUE_EVENT";
  author: ChatUser | null;
  /** Empty once deleted. */
  body: string;
  deleted: boolean;
  parentId: string | null;
  replyCount: number;
  lastReplyAt: string | null;
  /** Up to 3 people who replied in the thread. */
  replyUsers: ChatUser[];
  reactions: ChatReaction[];
  /** The issue an ISSUE_EVENT is about (restricted = the viewer can't open it: key only). */
  issue: RelatedIssue | null;
  /** Issue keys in the text that the viewer can open, shown as previews. Others stay plain text. */
  issues: Extract<RelatedIssue, { restricted: false }>[];
  editedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ChatChannelSummary = {
  id: string;
  kind: "PUBLIC" | "PRIVATE" | "DM";
  /** Null for direct messages. */
  name: string | null;
  /** What the list shows: the channel name, or the other people in a DM. */
  label: string;
  topic: string | null;
  isDefault: boolean;
  archived: boolean;
  projectId: string | null;
  /** The other people in a direct message. */
  dmUsers: ChatUser[];
  unread: boolean;
  member: boolean;
  memberCount: number;
  lastMessageAt: string;
};

export type ChatChannelDetail = ChatChannelSummary & {
  createdById: string | null;
  canManage: boolean;
  members: (ChatUser & { isActive: boolean })[];
  projectName: string | null;
};

/** Signals from the realtime service (ids only). */
export type ChatEvent =
  | { t: "msg"; c: string; m?: string; p?: string; dm?: string; n?: string }
  | { t: "chan"; c?: string }
  | { t: "typing"; c: string; u: string; n: string };
