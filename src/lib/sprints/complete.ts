/**
 * Completing a sprint (W4): what was finished, and which unfinished issues move on to the
 * backlog or another sprint. Done issues stay in the closed sprint as its history. A sub-task
 * goes wherever its parent goes; a sub-task whose parent isn't in this sprint moves on its own
 * when it isn't done. Pure, see complete.test.ts.
 */
import { countsInSprint } from "./events";

export type SprintIssue = { id: string; parentId: string | null; type: string; done: boolean; points: number | null };

export function planSprintCompletion(issues: readonly SprintIssue[]): {
  completedIssues: number;
  completedPoints: number;
  /** Issues that move on (unfinished ones, and the sub-tasks of unfinished parents). */
  move: string[];
} {
  const inSprint = new Map(issues.map((i) => [i.id, i]));
  const movesSelf = (i: SprintIssue) => !i.done;
  const move: string[] = [];
  for (const i of issues) {
    const parent = i.type === "SUBTASK" && i.parentId ? inSprint.get(i.parentId) : undefined;
    if (parent ? movesSelf(parent) : movesSelf(i)) move.push(i.id);
  }
  const finished = issues.filter((i) => countsInSprint(i.type) && i.done);
  return {
    completedIssues: finished.length,
    completedPoints: finished.reduce((n, i) => n + (i.points ?? 0), 0),
    move,
  };
}

/** "DEV Sprint 4": the next number after the board's existing sprints. */
export function nextSprintName(boardKey: string, existingNames: readonly string[]): string {
  const prefix = `${boardKey} Sprint `;
  let max = 0;
  for (const n of existingNames) {
    if (n.startsWith(prefix)) {
      const v = Number(n.slice(prefix.length));
      if (Number.isInteger(v) && v > max) max = v;
    }
  }
  return `${prefix}${Math.max(max, existingNames.length) + 1}`;
}

/** Default dates for starting a sprint now: today, plus the board's sprint length. */
export function defaultSprintDates(now: Date, lengthDays: number): { start: Date; end: Date } {
  return { start: now, end: new Date(now.getTime() + Math.max(1, lengthDays) * 86_400_000) };
}
