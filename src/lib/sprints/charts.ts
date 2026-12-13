/**
 * Sprint charts (W4) as pure functions, in the company's time zone. See charts.test.ts.
 *
 * Burndown: a Start point at the commitment, then the remaining work at the end of each sprint
 * day = the commitment plus every change recorded since (SprintEvent: issues added or removed,
 * estimates changed, issues finished or reopened). The guideline falls evenly from the
 * commitment at the start to zero at the end of the last day. The Start point means the line is
 * drawn from the first day (one point alone draws nothing).
 * Velocity: committed vs completed for the last closed sprints.
 */
import { shiftYmd, ymdInZone } from "@/lib/dashboard/series";

/** `start`: the sprint's start (the commitment); otherwise the end of `day`. */
export type BurndownPoint = { day: string; start: boolean; remaining: number | null; ideal: number };

export function burndown(input: {
  start: Date;
  end: Date;
  now: Date;
  committed: number;
  events: readonly { at: Date; delta: number }[];
  timeZone: string;
}): BurndownPoint[] {
  const first = ymdInZone(input.start, input.timeZone);
  const last = ymdInZone(input.end, input.timeZone);
  const today = ymdInZone(input.now, input.timeZone);
  const days: string[] = [];
  for (let d = first; d <= last && days.length < 366; d = shiftYmd(d, 1)) days.push(d);
  const sorted = [...input.events].map((e) => ({ day: ymdInZone(e.at, input.timeZone), delta: e.delta })).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  let running = input.committed;
  let k = 0;
  const span = Math.max(1, days.length);
  const ideal = (i: number) => Math.round(input.committed * (1 - i / span) * 10) / 10;
  const startPoint: BurndownPoint = { day: first, start: true, remaining: first <= today ? Math.max(0, input.committed) : null, ideal: ideal(0) };
  return [
    startPoint,
    ...days.map((day, i) => {
      while (k < sorted.length && sorted[k]!.day <= day) running += sorted[k++]!.delta;
      return { day, start: false, remaining: day <= today ? Math.max(0, running) : null, ideal: ideal(i + 1) };
    }),
  ];
}

export type VelocitySprint = {
  name: string;
  committedPoints: number | null;
  completedPoints: number | null;
  committedIssues: number | null;
  completedIssues: number | null;
};

/** Points when the team estimates (any sprint committed points), issue counts otherwise. */
export function velocity(sprints: readonly VelocitySprint[]): {
  unit: "points" | "issues";
  bars: { name: string; committed: number; completed: number }[];
  average: number | null;
} {
  const unit = sprints.some((s) => (s.committedPoints ?? 0) > 0) ? "points" : "issues";
  const bars = sprints.map((s) => ({
    name: s.name,
    committed: (unit === "points" ? s.committedPoints : s.committedIssues) ?? 0,
    completed: (unit === "points" ? s.completedPoints : s.completedIssues) ?? 0,
  }));
  const recent = bars.slice(-3);
  const average = recent.length ? Math.round((recent.reduce((n, b) => n + b.completed, 0) / recent.length) * 10) / 10 : null;
  return { unit, bars, average };
}

/** Whole days left until `end` (0 on the last day, negative once it's over), in the company's zone. */
export function daysLeft(end: Date, now: Date, timeZone: string): number {
  const a = ymdInZone(now, timeZone);
  const b = ymdInZone(end, timeZone);
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}
