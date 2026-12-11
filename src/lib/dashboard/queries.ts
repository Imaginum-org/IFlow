/**
 * Database reads for the dashboards (BE-30). Only timestamps (and assignee
 * ids) are read, never whole tickets, and counting happens here on the
 * server, in the company's time zone. Callers pass a ticket `where` that
 * already applies board access (ticketAccessWhere).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { log } from "@/lib/log";
import { isValidTimeZone } from "@/lib/meetings/time";
import { DEFAULT_SWEEP_TIME_ZONE } from "@/lib/board/overdue";
import { countByDay, dayLabels, dayStartUtc } from "./series";

/** The company's time zone (Organization.timezone), or UTC if unset/invalid. */
export async function companyTimeZone(): Promise<string> {
  const org = await prisma.organization.findFirst({ select: { timezone: true } });
  const tz = org?.timezone ?? "";
  return isValidTimeZone(tz) ? tz : DEFAULT_SWEEP_TIME_ZONE;
}

/** Upper bound on timestamps read per series: far above any real 90-day volume, so reads stay bounded. */
export const MAX_SERIES_ROWS = 50_000;

export type DailyPoint = { date: string; label: string; fullLabel: string; created: number; completed: number };

/**
 * Per-day "created" (Ticket.createdAt) and "completed" (Ticket.completedAt)
 * counts for `days` (oldest first, from lastNDays), within `where`.
 */
export async function dailyCreatedCompleted(where: Prisma.TicketWhereInput, days: string[], timeZone: string): Promise<DailyPoint[]> {
  if (days.length === 0) return [];
  const start = dayStartUtc(days[0], timeZone);
  const [created, completed] = await Promise.all([
    prisma.ticket.findMany({ where: { AND: [where, { createdAt: { gte: start } }] }, select: { createdAt: true }, take: MAX_SERIES_ROWS }),
    prisma.ticket.findMany({ where: { AND: [where, { completedAt: { gte: start } }] }, select: { completedAt: true }, take: MAX_SERIES_ROWS }),
  ]);
  warnIfCapped("dailyCreatedCompleted", created.length, completed.length);
  const c = countByDay(created.map((t) => t.createdAt), days, timeZone);
  const d = countByDay(completed.map((t) => t.completedAt), days, timeZone);
  const style = days.length > 7 ? "date" : "weekday";
  return days.map((date, i) => ({ date, ...dayLabels(date, style), created: c[i], completed: d[i] }));
}

/** Logs when a read hit MAX_SERIES_ROWS: the chart would undercount, which is the signal to move counting into SQL. */
export function warnIfCapped(where: string, ...lengths: number[]): void {
  if (lengths.some((n) => n >= MAX_SERIES_ROWS)) {
    log.warn("dashboard.series_capped", { query: where, cap: MAX_SERIES_ROWS, hint: "Counts are partial. Time to aggregate in the database." });
  }
}
