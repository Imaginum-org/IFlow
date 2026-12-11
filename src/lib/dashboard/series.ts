/**
 * Dashboard aggregation (BE-30) as pure functions: calendar days in the
 * company's time zone, per-day and per-bucket counts, and "top N + Other".
 * The database reads are in ./queries.ts; everything here is unit tested.
 */
import { zonedToUtc } from "@/lib/meetings/time";
import { ymdInZone } from "@/lib/board/overdue";

export { ymdInZone };

/** "YYYY-MM-DD" moved by `days` (calendar arithmetic, no time zone involved). */
export function shiftYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** The last `n` calendar days in `timeZone`, oldest first, ending today. */
export function lastNDays(now: Date, timeZone: string, n: number): string[] {
  const today = ymdInZone(now, timeZone);
  return Array.from({ length: n }, (_, i) => shiftYmd(today, i - (n - 1)));
}

/** The instant a calendar day starts in `timeZone` (DST-aware). */
export function dayStartUtc(ymd: string, timeZone: string): Date {
  try {
    return zonedToUtc(`${ymd}T00:00`, timeZone);
  } catch {
    return new Date(`${ymd}T00:00:00Z`);
  }
}

/** Short labels for a day: "Mon" (weekday) or "Dec 9", and "Mon, Dec 9". */
export function dayLabels(ymd: string, style: "weekday" | "date"): { label: string; fullLabel: string } {
  const noon = new Date(`${ymd}T12:00:00Z`);
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { ...o, timeZone: "UTC" }).format(noon);
  return {
    label: style === "weekday" ? f({ weekday: "short" }) : f({ month: "short", day: "numeric" }),
    fullLabel: f({ weekday: "short", month: "short", day: "numeric" }),
  };
}

/** How many of `dates` fall on each of `days` (in `timeZone`); dates outside are ignored. */
export function countByDay(dates: readonly (Date | null | undefined)[], days: readonly string[], timeZone: string): number[] {
  const index = new Map(days.map((d, i) => [d, i]));
  const out = days.map(() => 0);
  for (const d of dates) {
    if (!d) continue;
    const i = index.get(ymdInZone(d, timeZone));
    if (i !== undefined) out[i] += 1;
  }
  return out;
}

/** Consecutive groups of `size` days; each bucket is keyed by its first day. */
export function bucketDays(days: readonly string[], size: number): { key: string; days: string[] }[] {
  const out: { key: string; days: string[] }[] = [];
  for (let i = 0; i < days.length; i += size) out.push({ key: days[i], days: days.slice(i, i + size) });
  return out;
}

/** Per-bucket counts from per-day counts (`daily` lines up with the buckets' days, in order). */
export function sumIntoBuckets(daily: readonly number[], buckets: readonly { days: string[] }[]): number[] {
  let i = 0;
  return buckets.map((b) => {
    let s = 0;
    for (let k = 0; k < b.days.length; k++) s += daily[i++] ?? 0;
    return s;
  });
}

/**
 * The `n` largest by `total` (ties by name), and everything else summed into
 * one "Other" entry (null when nothing is left over).
 */
export function topNWithOther<T extends { total: number; displayName: string; values?: number[] }>(
  items: readonly T[],
  n: number,
): { top: T[]; other: { values: number[]; total: number; count: number } | null } {
  const sorted = [...items].sort((a, b) => b.total - a.total || a.displayName.localeCompare(b.displayName));
  const top = sorted.slice(0, n);
  const rest = sorted.slice(n);
  if (rest.length === 0) return { top, other: null };
  const width = Math.max(0, ...rest.map((r) => r.values?.length ?? 0));
  const values = Array.from({ length: width }, (_, i) => rest.reduce((s, r) => s + (r.values?.[i] ?? 0), 0));
  return { top, other: { values, total: rest.reduce((s, r) => s + r.total, 0), count: rest.length } };
}
