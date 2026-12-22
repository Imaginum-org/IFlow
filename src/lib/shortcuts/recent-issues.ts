/**
 * Issues this person opened lately, kept in this browser only (per signed-in user), for the
 * ⌘K palette's "Recent issues". Only ids, keys and titles are kept; opening one goes through
 * /browse, which checks access again.
 */
export type RecentIssue = { id: string; key: string; title: string; at: number };

/** Sent on `window` when the list changes, so an open list can refresh. */
export const RECENT_ISSUES_EVENT = "iflow:recent-issues";

const MAX = 8;
const storageKey = (userId: string) => `iflow:recent-issues:${userId}`;

export function readRecentIssues(userId: string): RecentIssue[] {
  if (!userId || typeof localStorage === "undefined") return [];
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(userId)) ?? "[]");
    return Array.isArray(raw)
      ? raw.filter((r): r is RecentIssue => r && typeof r.id === "string" && typeof r.key === "string" && typeof r.title === "string").slice(0, MAX)
      : [];
  } catch {
    return [];
  }
}

/** Puts an issue first (once). Safe to call on every open. */
export function rememberIssue(userId: string, issue: Omit<RecentIssue, "at">): void {
  if (!userId || typeof localStorage === "undefined") return;
  try {
    const next = [{ ...issue, title: issue.title.slice(0, 200), at: Date.now() }, ...readRecentIssues(userId).filter((r) => r.id !== issue.id)].slice(0, MAX);
    localStorage.setItem(storageKey(userId), JSON.stringify(next));
    window.dispatchEvent(new Event(RECENT_ISSUES_EVENT));
  } catch {
    /* storage full or blocked: recents are a nicety */
  }
}

/** Drops an issue that no longer opens (deleted, or access removed). */
export function forgetIssue(userId: string, id: string): void {
  if (!userId || typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(readRecentIssues(userId).filter((r) => r.id !== id)));
  } catch {
    /* ignore */
  }
}
