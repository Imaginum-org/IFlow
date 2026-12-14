/**
 * The list view's data (W3): one page of issues matching the URL filters, ANDed with what the
 * viewer may open (ticketAccessWhere) and, on a board's list, that board. Also used by the CSV
 * export with a bigger page.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ticketAccessWhere, type BoardViewer } from "@/lib/authz/board-policy";
import { issueKey } from "@/lib/board/keys";
import { filterOrderBy, filterWhere, type IssueFilters } from "./filters";

export const LIST_PAGE_SIZE = 50;
export const EXPORT_LIMIT = 5000;

export const issueRowSelect = {
  id: true,
  number: true,
  type: true,
  title: true,
  priority: true,
  dueDate: true,
  storyPoints: true,
  createdAt: true,
  updatedAt: true,
  completedAt: true,
  board: { select: { id: true, name: true, key: true } },
  column: { select: { id: true, name: true, category: true } },
  assignee: { select: { id: true, displayName: true, avatarColor: true } },
  extraAssignees: { select: { user: { select: { id: true, displayName: true, avatarColor: true } } } },
  labels: { select: { id: true, name: true, color: true } },
  sprint: { select: { id: true, name: true, state: true } },
  parent: { select: { number: true } },
  workItem: { select: { id: true } },
  _count: { select: { githubItems: { where: { item: { kind: "PULL_REQUEST" } } } } },
} satisfies Prisma.TicketSelect;

type Raw = Prisma.TicketGetPayload<{ select: typeof issueRowSelect }>;
type Person = { id: string; displayName: string; avatarColor: string };

export type IssueRow = {
  id: string;
  key: string;
  type: string;
  title: string;
  priority: string;
  status: { id: string; name: string; category: string };
  /** Everyone assigned, the main assignee first. */
  assignees: Person[];
  labels: { id: string; name: string; color: string }[];
  dueDate: string | null;
  storyPoints: number | null;
  sprint: { id: string; name: string; state: string } | null;
  board: { id: string; name: string; key: string };
  parentKey: string | null;
  createdAt: string;
  updatedAt: string;
  /** Mirrored from Page Tracker: edited there, so bulk edit skips it. */
  tracker: boolean;
  /** GitHub pull requests that mention it. */
  pullRequests: number;
};

export function toIssueRow(t: Raw): IssueRow {
  const people = [t.assignee, ...t.extraAssignees.map((a) => a.user)].filter((p): p is Person => !!p);
  return {
    id: t.id,
    key: issueKey(t.board.key, t.number),
    type: t.type,
    title: t.title,
    priority: t.priority,
    status: t.column,
    assignees: people.filter((p, i) => people.findIndex((x) => x.id === p.id) === i),
    labels: t.labels,
    dueDate: t.dueDate?.toISOString() ?? null,
    storyPoints: t.storyPoints,
    sprint: t.sprint,
    board: t.board,
    parentKey: t.parent ? issueKey(t.board.key, t.parent.number) : null,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    tracker: !!t.workItem,
    pullRequests: t._count.githubItems,
  };
}

/** The full `where` for a list: the viewer's access, the scope, the filters. */
export function issueListWhere(viewer: BoardViewer, filters: IssueFilters, scope: { boardId?: string }, now = new Date()): Prisma.TicketWhereInput {
  return {
    AND: [ticketAccessWhere(viewer), scope.boardId ? { boardId: scope.boardId } : {}, filterWhere(filters, { viewerId: viewer.id, now })],
  };
}

export async function listIssues(opts: {
  viewer: BoardViewer;
  filters: IssueFilters;
  scope: { boardId?: string };
  offset?: number;
  limit?: number;
  withTotal?: boolean;
}): Promise<{ rows: IssueRow[]; total: number | null; hasMore: boolean }> {
  const where = issueListWhere(opts.viewer, opts.filters, opts.scope);
  const limit = Math.min(opts.limit ?? LIST_PAGE_SIZE, EXPORT_LIMIT);
  const offset = Math.max(0, Math.min(opts.offset ?? 0, EXPORT_LIMIT));
  const [raw, total] = await Promise.all([
    prisma.ticket.findMany({ where, orderBy: filterOrderBy(opts.filters), select: issueRowSelect, skip: offset, take: limit + 1 }),
    opts.withTotal ? prisma.ticket.count({ where }) : Promise.resolve(null),
  ]);
  return { rows: raw.slice(0, limit).map(toIssueRow), total, hasMore: raw.length > limit };
}
