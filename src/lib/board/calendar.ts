/**
 * Month grid for a board's Calendar tab: which days to draw and which day each due date falls
 * on, in the viewer's time zone (as the cards and the issue panel show it). Pure helpers.
 */

/** "2026-12" → { year: 2026, month: 12 }, or null for anything else. */
export function parseMonth(value: string | undefined | null): { year: number; month: number } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  return { year, month };
}

export function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function shiftMonth(year: number, month: number, by: number): { year: number; month: number } {
  const i = year * 12 + (month - 1) + by;
  return { year: Math.floor(i / 12), month: (i % 12) + 1 };
}

/** The day (YYYY-MM-DD) a moment falls on in a time zone (undefined = the runtime's). */
export function ymdIn(date: Date, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/**
 * Every day shown for a month: whole weeks, Sunday first, so the grid always has full rows
 * (the days before and after the month are shown faded).
 */
export function monthGrid(year: number, month: number): { ymd: string; inMonth: boolean; day: number }[] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const start = new Date(first.getTime() - first.getUTCDay() * 86_400_000);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lastOffset = first.getUTCDay() + daysInMonth;
  const total = Math.ceil(lastOffset / 7) * 7;
  return Array.from({ length: total }, (_, i) => {
    const d = new Date(start.getTime() + i * 86_400_000);
    return { ymd: d.toISOString().slice(0, 10), inMonth: d.getUTCMonth() === month - 1, day: d.getUTCDate() };
  });
}

/** The due date saved when an issue is dropped on a day: noon of that day where the viewer is, as the panel saves it. */
export function dueOn(ymd: string): string {
  return new Date(`${ymd}T12:00:00`).toISOString();
}
