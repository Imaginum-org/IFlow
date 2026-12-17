/**
 * Time tracking in Jira's notation: "1w 2d 3h 30m" (a working day is 8 hours, a working week
 * 5 days). Stored as whole minutes. Pure helpers, shared by the issue panel and the server.
 */
export const MINUTES = { m: 1, h: 60, d: 8 * 60, w: 5 * 8 * 60 } as const;
/** The most one estimate or one work log may be: 10 working weeks... times 10. */
export const MAX_MINUTES = 100 * MINUTES.w;

/**
 * "2h 30m", "1.5h", "90m", "1d", "45" (minutes) → minutes; null when it isn't a duration.
 * Zero is allowed ("0m": nothing left).
 */
export function parseDuration(input: string): number | null {
  const text = input.trim().toLowerCase();
  if (!text) return null;
  if (/^\d+$/.test(text)) {
    const n = Number(text);
    return n <= MAX_MINUTES ? n : null;
  }
  const re = /(\d+(?:\.\d+)?)\s*([wdhm])/g;
  let total = 0;
  let consumed = "";
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    total += Number(m[1]) * MINUTES[m[2] as keyof typeof MINUTES];
    consumed += m[0];
  }
  // Everything typed must have been a part ("2h foo" is not a duration).
  if (!consumed || text.replace(/\s+/g, "") !== consumed.replace(/\s+/g, "")) return null;
  const minutes = Math.round(total);
  return minutes <= MAX_MINUTES ? minutes : null;
}

/** 150 → "2h 30m"; 480 → "1d"; 0 → "0m". */
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "0m";
  let left = Math.round(minutes);
  const parts: string[] = [];
  for (const [unit, size] of [["w", MINUTES.w], ["d", MINUTES.d], ["h", MINUTES.h], ["m", 1]] as const) {
    const n = Math.floor(left / size);
    if (n > 0) parts.push(`${n}${unit}`);
    left -= n * size;
  }
  return parts.join(" ");
}

/**
 * The time-tracking bar: what was logged against what's left. With no remaining estimate set,
 * remaining is the original estimate minus what was logged (never below zero).
 */
export function timeTracking(input: { estimate: number | null; remaining: number | null; spent: number }) {
  const remaining = input.remaining ?? (input.estimate !== null ? Math.max(0, input.estimate - input.spent) : null);
  const scale = Math.max(input.spent + (remaining ?? 0), input.estimate ?? 0, 1);
  return {
    spent: input.spent,
    remaining,
    estimate: input.estimate,
    spentPct: Math.min(100, Math.round((input.spent / scale) * 100)),
    /** Logged more than the original estimate. */
    over: input.estimate !== null && input.spent > input.estimate,
  };
}
