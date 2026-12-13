/**
 * What a change to an issue does to an active sprint's remaining work (W4). Every action that
 * changes an issue's sprint, story points or done-ness (or creates or deletes it) asks
 * sprintDeltas for the SprintEvent rows to write; the burndown adds them up. Pure, see
 * events.test.ts.
 *
 * Only issues that "count" take part: stories, tasks and bugs. Epics span sprints and sub-tasks
 * are part of their parent, as in Jira's sprint reports.
 */
export type SprintSide = {
  sprintId: string | null;
  points: number | null;
  done: boolean;
  /** A story, task or bug (not an epic or sub-task). */
  counted: boolean;
};

export type SprintDeltaKind = "ADDED" | "REMOVED" | "ESTIMATED" | "DONE" | "REOPENED";
export type SprintDelta = { sprintId: string; kind: SprintDeltaKind; points: number; issues: number };

export const countsInSprint = (type: string) => type !== "EPIC" && type !== "SUBTASK";

/** What one issue adds to a sprint's remaining work. */
export function remainingOf(side: SprintSide): { points: number; issues: number } {
  return side.done ? { points: 0, issues: 0 } : { points: side.points ?? 0, issues: 1 };
}

/**
 * Events for one issue going from `before` to `after` (null = it didn't exist / was deleted).
 * `isActive(sprintId)` says which sprints are running; nothing is recorded for the others,
 * because a sprint's starting point is the snapshot taken when it starts.
 */
export function sprintDeltas(beforeIn: SprintSide | null, afterIn: SprintSide | null, isActive: (sprintId: string) => boolean): SprintDelta[] {
  // An issue that doesn't count is as good as absent: a story that becomes an epic leaves the
  // sprint's work, a sub-task that becomes a story joins it.
  const before = beforeIn?.counted ? beforeIn : null;
  const after = afterIn?.counted ? afterIn : null;
  if (!before && !after) return [];
  const from = before?.sprintId ?? null;
  const to = after?.sprintId ?? null;
  const out: SprintDelta[] = [];
  const push = (sprintId: string, kind: SprintDeltaKind, d: { points: number; issues: number }) => {
    if (d.points !== 0 || d.issues !== 0) out.push({ sprintId, kind, ...d });
  };

  if (from && from === to) {
    if (!isActive(from) || !before || !after) return [];
    const a = remainingOf(after);
    const b = remainingOf(before);
    const kind: SprintDeltaKind = !before.done && after.done ? "DONE" : before.done && !after.done ? "REOPENED" : "ESTIMATED";
    push(from, kind, { points: a.points - b.points, issues: a.issues - b.issues });
    return out;
  }
  if (from && before && isActive(from)) {
    const b = remainingOf(before);
    push(from, "REMOVED", { points: -b.points, issues: -b.issues });
  }
  if (to && after && isActive(to)) push(to, "ADDED", remainingOf(after));
  return out;
}
