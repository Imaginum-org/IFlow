/**
 * ⌘K search (BE-32): query rules, as pure functions so they're unit tested.
 * The action is searchEverything in src/server/actions/search.actions.ts.
 */

/** Results per type (tickets, people, wiki, tracker, messages). */
export const SEARCH_PER_TYPE = 8;
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 100;

/**
 * Trimmed, whitespace-collapsed query, cut to SEARCH_MAX_LENGTH; null when it
 * isn't a string or is shorter than SEARCH_MIN_LENGTH (callers return no results).
 */
export function normalizeSearchQuery(q: unknown): string | null {
  if (typeof q !== "string") return null;
  // Control characters are dropped: they never match a title and only bloat the query.
  // eslint-disable-next-line no-control-regex
  const clean = q.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, SEARCH_MAX_LENGTH).trim();
  return clean.length >= SEARCH_MIN_LENGTH ? clean : null;
}

export type SearchResults = {
  tickets: { id: string; key: string; title: string; boardId: string; boardName: string; href: string }[];
  people: { id: string; displayName: string; username: string; avatarColor: string; href: string }[];
  wiki: { id: string; title: string; href: string }[];
  tracker: { id: string; name: string; href: string }[];
  /** Chat messages in channels the viewer can read; `where` is "#general" or "Asha" (a DM). */
  messages: { id: string; snippet: string; where: string; author: string; href: string }[];
};

export const EMPTY_SEARCH: SearchResults = { tickets: [], people: [], wiki: [], tracker: [], messages: [] };

/** A short piece of text around the first match, for a search result. Images become "[image]". */
export function snippetAround(text: string, q: string, width = 90): string {
  const clean = text.replace(/!\[[^\]\n]*\]\([^)\s]+\)/g, "[image]").replace(/\s+/g, " ").trim();
  const at = clean.toLowerCase().indexOf(q.toLowerCase());
  if (clean.length <= width) return clean;
  const start = Math.max(0, Math.min(at < 0 ? 0 : at - Math.floor(width / 3), clean.length - width));
  return `${start > 0 ? "…" : ""}${clean.slice(start, start + width).trim()}${start + width < clean.length ? "…" : ""}`;
}
