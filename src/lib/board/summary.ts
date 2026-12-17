/**
 * A board's Summary tab (as in Jira): what happened in the last week, how the work splits by
 * status, priority, type and person, and how far each epic has got. Pure helpers.
 */
export const WEEK_MS = 7 * 86_400_000;

export interface SummaryTicket {
  id: string;
  type: string;
  priority: string;
  columnId: string;
  assigneeId: string | null;
  parentId: string | null;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
  dueDate: Date | null;
}

export interface WeekCounts {
  done: number;
  updated: number;
  created: number;
  dueSoon: number;
}

/** The four numbers at the top: done, updated and created in the last 7 days; due in the next 7. */
export function weekCounts(tickets: SummaryTicket[], doneColumnIds: ReadonlySet<string>, now: number): WeekCounts {
  const since = now - WEEK_MS;
  const until = now + WEEK_MS;
  let done = 0, updated = 0, created = 0, dueSoon = 0;
  for (const t of tickets) {
    if (t.completedAt && t.completedAt.getTime() >= since && doneColumnIds.has(t.columnId)) done++;
    if (t.updatedAt.getTime() >= since) updated++;
    if (t.createdAt.getTime() >= since) created++;
    if (t.dueDate && !doneColumnIds.has(t.columnId)) {
      const d = t.dueDate.getTime();
      if (d >= now && d <= until) dueSoon++;
    }
  }
  return { done, updated, created, dueSoon };
}

export interface Slice {
  key: string;
  label: string;
  count: number;
  /** Share of the total, 0-100, rounded. */
  pct: number;
}

/** Counts per key, in the given order of keys, with labels; keys with no issues are kept (as zero). */
export function breakdown(values: string[], order: { key: string; label: string }[]): Slice[] {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  const total = values.length;
  return order.map((o) => {
    const count = counts.get(o.key) ?? 0;
    return { key: o.key, label: o.label, count, pct: total ? Math.round((count * 100) / total) : 0 };
  });
}

/** Open issues per person, busiest first; unassigned last. */
export function workload(tickets: SummaryTicket[], doneColumnIds: ReadonlySet<string>, names: Map<string, string>): Slice[] {
  const open = tickets.filter((t) => !doneColumnIds.has(t.columnId) && t.type !== "EPIC");
  const counts = new Map<string, number>();
  for (const t of open) {
    const k = t.assigneeId ?? "";
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const total = open.length;
  return [...counts.entries()]
    .map(([key, count]) => ({ key, label: key ? (names.get(key) ?? "Someone who left") : "Unassigned", count, pct: total ? Math.round((count * 100) / total) : 0 }))
    .sort((a, b) => (a.key === "" ? 1 : b.key === "" ? -1 : b.count - a.count || a.label.localeCompare(b.label)));
}

export interface EpicProgress {
  id: string;
  done: number;
  inProgress: number;
  toDo: number;
  total: number;
}

/** For each epic, how many of its issues are done, in progress, or not started. */
export function epicProgress(
  epicIds: string[],
  tickets: SummaryTicket[],
  categoryOf: (columnId: string) => string | undefined
): EpicProgress[] {
  return epicIds.map((id) => {
    const children = tickets.filter((t) => t.parentId === id);
    let done = 0, inProgress = 0;
    for (const c of children) {
      const cat = categoryOf(c.columnId);
      if (cat === "DONE") done++;
      else if (cat === "IN_PROGRESS" || cat === "IN_REVIEW") inProgress++;
    }
    return { id, done, inProgress, toDo: children.length - done - inProgress, total: children.length };
  });
}

const VERBS: Record<string, string> = {
  CREATED: "created",
  MOVED: "moved",
  ASSIGNED: "assigned",
  UNASSIGNED: "unassigned",
  COMMENTED: "commented on",
  EDITED: "edited",
  COMPLETED: "completed",
  REOPENED: "reopened",
  PRIORITY_CHANGED: "changed the priority of",
  DUE_DATE_CHANGED: "changed the due date of",
  LABEL_ADDED: "added a label to",
  LABEL_REMOVED: "removed a label from",
  TYPE_CHANGED: "changed the type of",
  PARENT_CHANGED: "changed the parent of",
  LINK_ADDED: "linked",
  LINK_REMOVED: "removed a link from",
  SPRINT_CHANGED: "changed the sprint of",
  ESTIMATE_CHANGED: "changed the estimate of",
  BOARD_CHANGED: "moved to this board",
};

/** "commented on", "moved"… for "Riya commented on DEV-4". */
export function activityVerb(action: string): string {
  return VERBS[action] ?? action.toLowerCase().replace(/_/g, " ");
}
