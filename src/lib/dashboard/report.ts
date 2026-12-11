/**
 * Reports page numbers (BE-30), computed on the server from timestamps in the
 * company's time zone. Pure, so it is unit tested (./report.test.ts).
 * Credit goes to the primary assignee (Ticket.assigneeId), as before.
 */
import { countByDay, dayLabels, sumIntoBuckets, topNWithOther, ymdInZone } from "./series";

export const REPORT_TOP_N = 8;

type Person = { id: string; displayName: string; avatarColor: string };

export type ReportData = {
  buckets: { key: string; label: string }[];
  /** Everything completed per bucket (including unassigned work). */
  team: number[];
  /** Top REPORT_TOP_N people by completed count; `values` line up with `buckets`. */
  people: (Person & { values: number[]; total: number })[];
  other: { values: number[]; total: number; count: number } | null;
  workload: (Person & { open: number })[];
  workloadOther: { open: number; count: number } | null;
  /** Every person, for the table view. */
  table: (Person & { completed: number; open: number; onTimeRate: number | null; avgCycleDays: number | null })[];
  /** Share (0-100) of completed tickets with a due date that were done on or before their due day; null if none had one. */
  teamOnTimeRate?: number | null;
};

/**
 * Average days from created to finished, one decimal; null when there is no
 * usable duration. A ticket whose completedAt is before its createdAt
 * (imported or seeded data, clock skew) is left out, not counted, so it can't
 * pull the average down (or below zero).
 */
export function averageCycleDays(tickets: { createdAt: Date; completedAt: Date | null }[]): number | null {
  const durations: number[] = [];
  for (const t of tickets) {
    if (!t.completedAt) continue;
    const ms = t.completedAt.getTime() - t.createdAt.getTime();
    if (Number.isFinite(ms) && ms >= 0) durations.push(ms);
  }
  if (durations.length === 0) return null;
  const totalMs = durations.reduce((s, ms) => s + ms, 0);
  return Math.round((totalMs / durations.length / 86_400_000) * 10) / 10;
}

export function buildReport(input: {
  buckets: { key: string; days: string[] }[];
  timeZone: string;
  intervalLabel: string;
  users: Person[];
  completed: { createdAt: Date; completedAt: Date | null; dueDate: Date | null; assigneeId: string | null }[];
  open: { assigneeId: string | null }[];
}): ReportData & { allPeople: (Person & { values: number[]; total: number })[]; allWorkload: (Person & { open: number })[] } {
  const { buckets, timeZone, users } = input;
  const days = buckets.flatMap((b) => b.days);
  const labels = buckets.map((b, i) =>
    b.days.length === 1 ? { key: b.key, label: dayLabels(b.key, "weekday").label } : { key: b.key, label: `${input.intervalLabel} ${i + 1}` },
  );

  const team = sumIntoBuckets(countByDay(input.completed.map((t) => t.completedAt), days, timeZone), buckets);

  const byPerson = new Map<string, typeof input.completed>();
  for (const t of input.completed) {
    if (!t.assigneeId) continue;
    const list = byPerson.get(t.assigneeId) ?? [];
    list.push(t);
    byPerson.set(t.assigneeId, list);
  }
  const openBy = new Map<string, number>();
  for (const t of input.open) if (t.assigneeId) openBy.set(t.assigneeId, (openBy.get(t.assigneeId) ?? 0) + 1);

  const allPeople = users.map((u) => {
    const values = sumIntoBuckets(countByDay((byPerson.get(u.id) ?? []).map((t) => t.completedAt), days, timeZone), buckets);
    return { ...u, values, total: values.reduce((a, b) => a + b, 0) };
  });
  const { top, other } = topNWithOther(allPeople, REPORT_TOP_N);

  const allWorkload = users.map((u) => ({ ...u, open: openBy.get(u.id) ?? 0, total: openBy.get(u.id) ?? 0 }));
  const wl = topNWithOther(allWorkload.filter((w) => w.open > 0), REPORT_TOP_N);

  const table = users.map((u) => {
    const done = (byPerson.get(u.id) ?? []).filter((t) => t.completedAt);
    const withDue = done.filter((t) => t.dueDate);
    // On time = finished on or before the due DAY (company calendar), not the due instant.
    const onTime = withDue.filter((t) => ymdInZone(t.completedAt!, timeZone) <= ymdInZone(t.dueDate!, timeZone)).length;
    return {
      ...u,
      completed: done.length,
      open: openBy.get(u.id) ?? 0,
      onTimeRate: withDue.length ? Math.round((onTime / withDue.length) * 100) : null,
      avgCycleDays: averageCycleDays(done),
    };
  });

  const allWithDue = input.completed.filter((t) => t.completedAt && t.dueDate);
  const allOnTime = allWithDue.filter((t) => ymdInZone(t.completedAt!, timeZone) <= ymdInZone(t.dueDate!, timeZone)).length;

  return {
    buckets: labels,
    team,
    people: top,
    other,
    workload: wl.top.map(({ total: _t, ...w }) => w),
    workloadOther: wl.other ? { open: wl.other.total, count: wl.other.count } : null,
    table,
    teamOnTimeRate: allWithDue.length ? Math.round((allOnTime / allWithDue.length) * 100) : null,
    allPeople,
    allWorkload: allWorkload.map(({ total: _t, ...w }) => w),
  };
}
