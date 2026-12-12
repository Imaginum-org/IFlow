/**
 * Overdue sweep (BE-02): To-do tickets whose due date has passed move to the
 * board's Backlog. Columns are matched by CATEGORY (TODO → BACKLOG), never by
 * name, so renamed columns still work. Runs through the sweepOverdueTickets
 * action (board.actions.ts), which logs a MOVED activity per ticket; it no
 * longer happens silently during page render.
 *
 * Pure functions only (no database), unit tested in ./overdue.test.ts.
 */
import type { ColumnCategory } from "@prisma/client";

/** Most tickets moved by one sweep; the next sweep picks up the rest. */
export const SWEEP_LIMIT = 200;

export const DEFAULT_SWEEP_TIME_ZONE = "UTC";

/** Calendar date ("YYYY-MM-DD") of `d` in `timeZone` (falls back to UTC for an unknown zone). */
export function ymdInZone(d: Date, timeZone: string): string {
  const fmt = (tz: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  try {
    return fmt(timeZone);
  } catch {
    return fmt(DEFAULT_SWEEP_TIME_ZONE);
  }
}

/**
 * Has the board been swept already on today's company day? The sweep moves tickets whose
 * due day is before today, so once per day finds everything (BE-02, M1 `Board.lastSweptAt`).
 */
export function sweptToday(lastSweptAt: Date | null | undefined, now: Date, timeZone: string): boolean {
  if (!lastSweptAt || Number.isNaN(lastSweptAt.getTime())) return false;
  return ymdInZone(lastSweptAt, timeZone) === ymdInZone(now, timeZone);
}

/**
 * Overdue = the due date's calendar day, in the company's time zone, is
 * strictly before today's. A ticket due today is not overdue.
 */
export function isOverdue(dueDate: Date | null | undefined, now: Date, timeZone: string): boolean {
  if (!dueDate || Number.isNaN(dueDate.getTime())) return false;
  return ymdInZone(dueDate, timeZone) < ymdInZone(now, timeZone);
}

export type SweepColumn = { id: string; category: ColumnCategory; order: number };

/**
 * Which columns the sweep reads from (every TODO-category column) and the one
 * it moves to (the left-most BACKLOG-category column). `to` is null when the
 * board has no Backlog column, or no To-do column: then nothing moves.
 */
export function pickSweepColumns(columns: readonly SweepColumn[]): { fromIds: string[]; to: string | null } {
  const sorted = [...columns].sort((a, b) => a.order - b.order);
  const fromIds = sorted.filter((c) => c.category === "TODO").map((c) => c.id);
  const backlog = sorted.find((c) => c.category === "BACKLOG");
  if (!backlog || fromIds.length === 0) return { fromIds: [], to: null };
  return { fromIds, to: backlog.id };
}

export type SweepTicket = {
  id: string;
  columnId: string;
  dueDate: Date | null;
  /** Mirrors a Page Tracker work item: its column is driven by the tracker workflow, so it never moves here. */
  trackerManaged: boolean;
};

/** Ids of the tickets to move, oldest due date first, at most SWEEP_LIMIT. */
export function selectOverdueTickets(
  tickets: readonly SweepTicket[],
  fromIds: readonly string[],
  now: Date,
  timeZone: string,
): string[] {
  const from = new Set(fromIds);
  return tickets
    .filter((t) => from.has(t.columnId) && !t.trackerManaged && isOverdue(t.dueDate, now, timeZone))
    .sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime())
    .slice(0, SWEEP_LIMIT)
    .map((t) => t.id);
}
