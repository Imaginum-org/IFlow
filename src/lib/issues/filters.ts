/**
 * Issue filters that live in the address (W3): /board/<id>/list?assignee=me&status=TODO,IN_PROGRESS
 * so a filtered view can be shared, reloaded and saved. Pure and unit tested (filters.test.ts):
 * parse never throws and drops anything it doesn't understand, serialize gives one stable string
 * for the same filters, and filterWhere turns them into a Prisma `where`. Access is NOT decided
 * here: callers always AND this with ticketAccessWhere.
 */
import type { Prisma } from "@prisma/client";
import { issueKeyWhere } from "@/lib/board/key-lookup";

export const STATUS_CATEGORIES = ["BACKLOG", "TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"] as const;
export const ISSUE_TYPES = ["EPIC", "STORY", "TASK", "BUG", "SUBTASK"] as const;
export const PRIORITIES = ["URGENT", "HIGH", "MEDIUM", "LOW"] as const;
export const DUE_OPTIONS = ["overdue", "week", "none"] as const;
export const SORT_KEYS = ["updated", "created", "priority", "due", "key", "rank", "points"] as const;

export type StatusCategory = (typeof STATUS_CATEGORIES)[number];
export type IssueTypeName = (typeof ISSUE_TYPES)[number];
export type PriorityName = (typeof PRIORITIES)[number];
export type DueOption = (typeof DUE_OPTIONS)[number];
export type SortKey = (typeof SORT_KEYS)[number];

export type IssueFilters = {
  /** Words in the title or description, or an issue key (DEV-42). */
  q: string;
  /** People (ids), "me" or "none" (unassigned). Any of them. */
  assignee: string[];
  /** Status by meaning, across boards. */
  status: StatusCategory[];
  /** Status by column (one board's list). */
  column: string[];
  type: IssueTypeName[];
  priority: PriorityName[];
  label: string[];
  /** Boards (the all-issues list). */
  board: string[];
  /** Sprint ids, "active" (the board's running sprint) or "none" (the backlog). */
  sprint: string[];
  due: DueOption | null;
  sort: SortKey;
  dir: "asc" | "desc";
};

export const DEFAULT_SORT: { sort: SortKey; dir: "asc" | "desc" } = { sort: "updated", dir: "desc" };

export const EMPTY_FILTERS: IssueFilters = {
  q: "",
  assignee: [],
  status: [],
  column: [],
  type: [],
  priority: [],
  label: [],
  board: [],
  sprint: [],
  due: null,
  ...DEFAULT_SORT,
};

const MAX_VALUES = 50;
const MAX_Q = 100;
const ID = /^[A-Za-z0-9_-]{1,40}$/;

type ParamSource = URLSearchParams | Record<string, string | string[] | undefined>;

function read(source: ParamSource, key: string): string | null {
  if (source instanceof URLSearchParams) return source.get(key);
  const v = source[key];
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

/** "a,b,,a" → ["a","b"], keeping only values `ok` accepts, at most MAX_VALUES. */
function list<T extends string>(raw: string | null, ok: (v: string) => v is T): T[] {
  if (!raw) return [];
  const out: T[] = [];
  for (const part of raw.split(",")) {
    const v = part.trim();
    if (v && ok(v) && !out.includes(v)) out.push(v);
    if (out.length >= MAX_VALUES) break;
  }
  return out;
}

const oneOf =
  <T extends string>(values: readonly T[]) =>
  (v: string): v is T =>
    (values as readonly string[]).includes(v);
const isId = (v: string): v is string => ID.test(v);
const isUpperOf =
  <T extends string>(values: readonly T[]) =>
  (v: string): v is T =>
    (values as readonly string[]).includes(v.toUpperCase());

/** Reads filters from a URL's query. Never throws; unknown or malformed values are dropped. */
export function parseFilters(source: ParamSource): IssueFilters {
  const sort = read(source, "sort");
  const dir = read(source, "dir");
  const due = read(source, "due");
  const upper = <T extends string>(values: readonly T[], key: string) =>
    list(read(source, key), isUpperOf(values)).map((v) => v.toUpperCase() as T).filter((v, i, a) => a.indexOf(v) === i);
  const sortKey = sort && oneOf(SORT_KEYS)(sort) ? sort : DEFAULT_SORT.sort;
  return {
    q: (read(source, "q") ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_Q),
    assignee: list(read(source, "assignee"), isId),
    status: upper(STATUS_CATEGORIES, "status"),
    column: list(read(source, "column"), isId),
    type: upper(ISSUE_TYPES, "type"),
    priority: upper(PRIORITIES, "priority"),
    label: list(read(source, "label"), isId),
    board: list(read(source, "board"), isId),
    sprint: list(read(source, "sprint"), isId),
    due: due && oneOf(DUE_OPTIONS)(due) ? due : null,
    sort: sortKey,
    dir: dir === "asc" || dir === "desc" ? dir : sortKey === DEFAULT_SORT.sort ? DEFAULT_SORT.dir : defaultDir(sortKey),
  };
}

/** The natural direction for a sort: newest, most urgent and soonest first; keys and rank in order. */
export function defaultDir(sort: SortKey): "asc" | "desc" {
  return sort === "due" || sort === "key" || sort === "rank" ? "asc" : "desc";
}

/** One stable query string for the same filters (no leading "?"); defaults are left out. */
export function serializeFilters(f: IssueFilters): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  const lists: [keyof IssueFilters, string[]][] = [
    ["assignee", f.assignee],
    ["status", f.status],
    ["column", f.column],
    ["type", f.type],
    ["priority", f.priority],
    ["label", f.label],
    ["board", f.board],
    ["sprint", f.sprint],
  ];
  for (const [k, v] of lists) if (v.length) p.set(k, v.join(","));
  if (f.due) p.set("due", f.due);
  if (f.sort !== DEFAULT_SORT.sort || f.dir !== DEFAULT_SORT.dir) {
    p.set("sort", f.sort);
    if (f.dir !== defaultDir(f.sort)) p.set("dir", f.dir);
  }
  return p.toString().replace(/%2C/g, ",");
}

/** How many filters are on (sort doesn't count). */
export function activeFilterCount(f: IssueFilters): number {
  return (
    (f.q ? 1 : 0) +
    [f.assignee, f.status, f.column, f.type, f.priority, f.label, f.board, f.sprint].filter((v) => v.length > 0).length +
    (f.due ? 1 : 0)
  );
}

const KEY = /^([A-Za-z][A-Za-z0-9]{1,9})-([1-9][0-9]{0,6})$/;

/**
 * The Prisma `where` for these filters. `viewerId` stands in for "me"; `now` decides overdue and
 * "due this week". Each filter is ANDed; values inside one filter are ORed.
 */
export function filterWhere(f: IssueFilters, ctx: { viewerId: string; now: Date }): Prisma.TicketWhereInput {
  const and: Prisma.TicketWhereInput[] = [];

  if (f.q) {
    const key = KEY.exec(f.q);
    const text: Prisma.TicketWhereInput[] = [
      { title: { contains: f.q, mode: "insensitive" } },
      { description: { contains: f.q, mode: "insensitive" } },
    ];
    if (key) {
      const k = key[1]!.toUpperCase();
      const n = Number(key[2]);
      text.push(issueKeyWhere({ boardKey: k, number: n }));
    }
    and.push({ OR: text });
  }

  if (f.assignee.length) {
    const ids = f.assignee.filter((a) => a !== "none").map((a) => (a === "me" ? ctx.viewerId : a));
    const or: Prisma.TicketWhereInput[] = [];
    if (ids.length) or.push({ assigneeId: { in: ids } }, { extraAssignees: { some: { userId: { in: ids } } } });
    if (f.assignee.includes("none")) or.push({ assigneeId: null, extraAssignees: { none: {} } });
    and.push({ OR: or });
  }

  if (f.status.length) and.push({ column: { category: { in: f.status } } });
  if (f.column.length) and.push({ columnId: { in: f.column } });
  if (f.type.length) and.push({ type: { in: f.type } });
  if (f.priority.length) and.push({ priority: { in: f.priority } });
  if (f.label.length) and.push({ labels: { some: { id: { in: f.label } } } });
  if (f.board.length) and.push({ boardId: { in: f.board } });

  if (f.sprint.length) {
    const ids = f.sprint.filter((s) => s !== "active" && s !== "none");
    const or: Prisma.TicketWhereInput[] = [];
    if (ids.length) or.push({ sprintId: { in: ids } });
    if (f.sprint.includes("active")) or.push({ sprint: { state: "ACTIVE" } });
    if (f.sprint.includes("none")) or.push({ sprintId: null });
    and.push({ OR: or });
  }

  if (f.due === "overdue") and.push({ dueDate: { lt: ctx.now }, column: { category: { not: "DONE" } } });
  if (f.due === "week") and.push({ dueDate: { gte: ctx.now, lt: new Date(ctx.now.getTime() + 7 * 86_400_000) } });
  if (f.due === "none") and.push({ dueDate: null });

  return and.length ? { AND: and } : {};
}

/** Sort order; the id breaks ties so paging never skips or repeats an issue. */
export function filterOrderBy(f: Pick<IssueFilters, "sort" | "dir">): Prisma.TicketOrderByWithRelationInput[] {
  const d = f.dir;
  const nulls = { sort: d, nulls: "last" as const };
  switch (f.sort) {
    case "created":
      return [{ createdAt: d }, { id: d }];
    case "priority":
      // The enum is declared LOW, MEDIUM, HIGH, URGENT, so "desc" puts urgent first.
      return [{ priority: d }, { updatedAt: "desc" }, { id: "asc" }];
    case "due":
      return [{ dueDate: nulls }, { id: "asc" }];
    case "key":
      return [{ board: { key: d } }, { number: d }];
    case "rank":
      return [{ rank: d }, { id: "asc" }];
    case "points":
      return [{ storyPoints: nulls }, { id: "asc" }];
    default:
      return [{ updatedAt: d }, { id: d }];
  }
}
