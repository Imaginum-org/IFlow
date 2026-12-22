import { plainLine } from "./format";

/**
 * Team chat rules that both the server and the browser use (no database access here).
 */

export const MAX_MESSAGE_LENGTH = 4000;
export const MAX_TOPIC_LENGTH = 250;
/** A direct message is between 2 and this many people (the sender included). */
export const MAX_DM_PEOPLE = 8;
export const DEFAULT_CHANNEL_NAME = "general";
export const MESSAGES_PAGE = 50;

/** The reactions people can add. A fixed set keeps stored values predictable. */
export const CHAT_EMOJI = [
  "👍", "❤️", "😂", "🎉", "👀", "✅", "🙏", "🔥",
  "👏", "😄", "😮", "😢", "🚀", "💯", "🤔", "👎",
  "⭐", "💡", "⚠️", "❌", "🙌", "😅", "🫡", "☕",
] as const;
export const QUICK_EMOJI = ["👍", "❤️", "😂", "🎉", "👀", "✅"] as const;
export type ChatEmoji = (typeof CHAT_EMOJI)[number];
export function isChatEmoji(s: unknown): s is ChatEmoji {
  return typeof s === "string" && (CHAT_EMOJI as readonly string[]).includes(s);
}

/** What the message box's emoji button offers (messages can hold any emoji). */
export const COMPOSER_EMOJI = [
  ...CHAT_EMOJI,
  "🙂", "😊", "😉", "😍", "😎", "🤩", "🥳", "😇",
  "🤣", "😬", "🙄", "😴", "😭", "😡", "🤯", "🤷",
  "👋", "🤝", "💪", "🤞", "👌", "✌️", "👇", "👉",
  "💬", "📌", "📅", "📎", "🐛", "🔧", "🎯", "🏆",
] as const;

/** Notifies every member of the channel. Not in direct messages. */
export const EVERYONE_HANDLES = ["channel", "everyone"] as const;
export function mentionsEveryone(body: string): boolean {
  return /(?:^|[\s(>"'*_~])@(?:channel|everyone)(?![a-z0-9_])/i.test(body);
}

/**
 * What someone typed as a channel name, made valid: lowercase, spaces become "-",
 * other characters dropped, at most 40 characters ("Design Team!" → "design-team").
 */
export function normalizeChannelName(input: string): string {
  return input
    .trim()
    .replace(/^#+/, "")
    .toLowerCase()
    .replace(/[\s.]+/g, "-")
    .replace(/[^a-z0-9_-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^[-_]+/, "")
    .slice(0, 40)
    .replace(/[-_]+$/, "");
}

/** Why a (normalized) channel name can't be used, or null. Matches the database's CHECK. */
export function channelNameProblem(name: string): string | null {
  if (!name) return "Give the channel a name";
  if (name.length < 2) return "Channel names need at least 2 characters";
  if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(name)) return "Use lowercase letters, numbers, - and _";
  return null;
}

/** One conversation per group of people: the members' ids, sorted, joined with ":". */
export function dmKeyOf(userIds: string[]): string {
  return [...new Set(userIds)].sort().join(":");
}

/** The people in a DM, from its key. */
export function dmMembersOf(key: string): string[] {
  return key.split(":").filter(Boolean);
}

/** Issue keys mentioned in a message (DEV-42), each once, in order; at most `max`. */
export function issueKeysIn(body: string, max = 5): string[] {
  const out: string[] = [];
  // Not inside a word or a URL path (…/DEV-42 still counts after a slash, so require a boundary before).
  for (const m of body.matchAll(/(?:^|[^A-Za-z0-9_\/-])([A-Z][A-Z0-9]{1,9}-[1-9][0-9]{0,6})(?![A-Za-z0-9_-])/g)) {
    const key = m[1]!;
    if (!out.includes(key)) out.push(key);
    if (out.length >= max) break;
  }
  return out;
}

/** A message's first line, for an issue title made from it. Images become "[image]". */
export function titleFromMessage(body: string, max = 120): string {
  const text = body
    .replace(/!\[[^\]\n]*\]\([^)\s]+\)/g, "[image]")
    .split("\n")
    .map(plainLine)
    .find((l) => l && l !== "[image]");
  if (!text) return "Issue from chat";
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/** Messages by the same person less than this apart are shown as one group. */
export const GROUP_GAP_MS = 5 * 60 * 1000;

/** The calendar day of a time in a zone ("2026-12-13"); the browser's own zone when none is given. */
export function dayKeyOf(iso: string | Date, timeZone?: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone });
}

/** Whether `msg` continues the previous message's group (same author, same day, close in time). */
export function continuesGroup(
  prev: { authorId: string | null; kind: string; createdAt: string } | undefined,
  msg: { authorId: string | null; kind: string; createdAt: string },
  timeZone?: string,
): boolean {
  if (!prev || prev.kind !== "USER" || msg.kind !== "USER" || !prev.authorId || prev.authorId !== msg.authorId) return false;
  const gap = new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime();
  return gap < GROUP_GAP_MS && dayKeyOf(prev.createdAt, timeZone) === dayKeyOf(msg.createdAt, timeZone);
}

/** "Today", "Yesterday" or "Mon, 9 Dec" (with the year when it isn't this year), in a zone. */
export function dayLabel(iso: string, now: Date | number = new Date(), timeZone?: string): string {
  const day = dayKeyOf(iso, timeZone);
  const today = dayKeyOf(new Date(now), timeZone);
  const yesterday = dayKeyOf(new Date(new Date(now).getTime() - 86_400_000), timeZone);
  if (day === today) return "Today";
  if (day === yesterday) return "Yesterday";
  return new Date(iso).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
    ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}),
  });
}

/** "3:04 PM" in a zone. */
export function timeLabel(iso: string, timeZone?: string): string {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone });
}

/** Is a channel unread for a member? Only messages after their last read count. */
export function isUnread(lastMessageAt: Date | string, lastReadAt: Date | string): boolean {
  return new Date(lastMessageAt).getTime() > new Date(lastReadAt).getTime();
}

/** "Asha", "Asha and Ravi", "Asha, Ravi and 2 others": names for a DM. */
export function peopleLabel(names: string[]): string {
  if (names.length === 0) return "Just you";
  if (names.length === 1) return names[0]!;
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} others`;
}

/** Cursor for older messages: "<createdAt ISO>|<id>". */
export function encodeCursor(createdAt: Date | string, id: string): string {
  return `${new Date(createdAt).toISOString()}|${id}`;
}
export function decodeCursor(cursor: string | null | undefined): { createdAt: Date; id: string } | null {
  if (!cursor) return null;
  const [iso, id] = cursor.split("|");
  const createdAt = new Date(iso ?? "");
  if (!id || !/^[a-z0-9]{10,40}$/i.test(id) || Number.isNaN(createdAt.getTime())) return null;
  return { createdAt, id };
}
