/**
 * Timeline maths: an issue is a bar from its start date to its due date, measured in whole
 * local days from the chart's first day. Dates are saved at local noon (as the date pickers do),
 * so a day never slips across midnight. Pure helpers.
 */
const DAY = 86_400_000;

/** Local midnight of a date. */
export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Whole days from `origin` to `d` (both taken as local days). */
export function dayIndex(d: Date, origin: Date): number {
  return Math.round((startOfDay(d).getTime() - startOfDay(origin).getTime()) / DAY);
}

/** The local day `n` days after `origin`, at noon (how start and due dates are stored). */
export function dayAt(origin: Date, n: number): Date {
  const o = startOfDay(origin);
  return new Date(o.getFullYear(), o.getMonth(), o.getDate() + n, 12);
}

export type Span = { start: number; end: number };

/**
 * An issue's bar in day indexes (end inclusive), or null without dates. With only one of the
 * two dates, the bar is that one day. A start after the due date is drawn the right way round.
 */
export function barOf(item: { startDate: Date | string | null; dueDate: Date | string | null }, origin: Date): Span | null {
  const s = item.startDate ? dayIndex(new Date(item.startDate), origin) : null;
  const e = item.dueDate ? dayIndex(new Date(item.dueDate), origin) : null;
  if (s === null && e === null) return null;
  const a = s ?? e!;
  const b = e ?? s!;
  return { start: Math.min(a, b), end: Math.max(a, b) };
}

/** The span covering all of an epic's issues (for an epic without dates of its own). */
export function coverOf(spans: (Span | null)[]): Span | null {
  const real = spans.filter((s): s is Span => !!s);
  if (!real.length) return null;
  return { start: Math.min(...real.map((s) => s.start)), end: Math.max(...real.map((s) => s.end)) };
}

/**
 * The days the chart shows: from the start of the month before the earliest date (or this month)
 * to the end of the month after the latest date, and at least four months.
 */
export function chartRange(dates: Date[], today: Date): { origin: Date; days: number } {
  const all = [...dates, today];
  const min = new Date(Math.min(...all.map((d) => d.getTime())));
  const max = new Date(Math.max(...all.map((d) => d.getTime())));
  const origin = new Date(min.getFullYear(), min.getMonth() - 1, 1);
  let end = new Date(max.getFullYear(), max.getMonth() + 2, 1);
  const minEnd = new Date(origin.getFullYear(), origin.getMonth() + 4, 1);
  if (end < minEnd) end = minEnd;
  return { origin, days: dayIndex(end, origin) };
}

/** Where a drag puts a bar: moved whole, or one end stretched (never shorter than a day). */
export function dragSpan(span: Span, mode: "move" | "start" | "end", delta: number): Span {
  if (mode === "move") return { start: span.start + delta, end: span.end + delta };
  if (mode === "start") return { start: Math.min(span.start + delta, span.end), end: span.end };
  return { start: span.start, end: Math.max(span.end + delta, span.start) };
}

/** Months in the chart, for the header: where each starts (day index) and how many days it has. */
export function monthsIn(origin: Date, days: number): { label: string; start: number; length: number }[] {
  const out: { label: string; start: number; length: number }[] = [];
  let d = new Date(origin.getFullYear(), origin.getMonth(), 1);
  while (dayIndex(d, origin) < days) {
    const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    const start = Math.max(0, dayIndex(d, origin));
    out.push({
      label: new Intl.DateTimeFormat("en-US", { month: "short", ...(d.getMonth() === 0 || out.length === 0 ? { year: "numeric" } : {}) }).format(d),
      start,
      length: Math.min(days, dayIndex(next, origin)) - start,
    });
    d = next;
  }
  return out;
}
