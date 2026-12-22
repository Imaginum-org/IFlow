/**
 * How a person has arranged their sidebar. Kept in a cookie, not localStorage, so the server draws
 * it right the first time and nothing jumps after the page loads. It holds only layout choices.
 */
export const NAV_COOKIE = "iflow_nav";

export type NavPrefs = {
  /** Narrow, icons only. */
  rail: boolean;
  /** Sections that are folded, by name. */
  closed: string[];
  /** Pages moved under "More", by address. */
  hidden: string[];
};

const names = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && x.length <= 40))].slice(0, 40) : []);

/** Anything unreadable gives the normal sidebar. */
export function parseNavPrefs(raw: string | undefined): NavPrefs {
  let v: unknown = null;
  try {
    v = JSON.parse(decodeURIComponent(raw ?? ""));
  } catch {
    try {
      v = JSON.parse(raw ?? "");
    } catch {
      /* no cookie yet, or something else wrote it */
    }
  }
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { rail: o.rail === true, closed: names(o.closed), hidden: names(o.hidden) };
}

export const navPrefsCookie = (p: NavPrefs) => `${NAV_COOKIE}=${encodeURIComponent(JSON.stringify(p))}; path=/; max-age=31536000; samesite=lax`;

/** Adds the name if it is missing, removes it if it is there. */
export const flip = (list: string[], name: string) => (list.includes(name) ? list.filter((n) => n !== name) : [...list, name]);

/** The boards listed before "Show all": starred ones first, then others up to the limit. The open board is always there. */
export function shortBoardList<T extends { id: string }>(boards: T[], starred: ReadonlySet<string>, activeId: string | null, limit = 6): T[] {
  const ordered = [...boards.filter((b) => starred.has(b.id)), ...boards.filter((b) => !starred.has(b.id))];
  if (ordered.length <= limit + 1) return ordered; // "Show 1 more" would take the room of the board itself
  const short = ordered.slice(0, limit);
  const active = ordered.find((b) => b.id === activeId);
  return active && !short.includes(active) ? [...short, active] : short;
}
