/**
 * An issue's parent, children, links and watchers, as the issue panel shows them (W2).
 * Related issues the viewer can't open come back as `{ key, restricted: true }`: the key only,
 * never the title, status or board.
 */
import type { ColumnCategory, Priority, TicketType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ticketAccessWhere, ticketHref, type BoardViewer } from "@/lib/authz/board-policy";
import { issueKey } from "./keys";
import { childProgress } from "./hierarchy";
import { LINK_KIND_ORDER, linkFromSide, type LinkKind } from "./links";

/** Children listed in the panel; the progress counts cover all of them. */
const CHILDREN_SHOWN = 100;

const relatedSelect = {
  id: true,
  number: true,
  title: true,
  type: true,
  priority: true,
  boardId: true,
  board: { select: { key: true } },
  column: { select: { name: true, category: true } },
  assignee: { select: { id: true, displayName: true, avatarColor: true } },
} as const;

type RelatedRow = {
  id: string;
  number: number;
  title: string;
  type: TicketType;
  priority: Priority;
  boardId: string;
  board: { key: string };
  column: { name: string; category: ColumnCategory };
  assignee: { id: string; displayName: string; avatarColor: string | null } | null;
};

export type RelatedIssue =
  | { restricted: true; key: string }
  | {
      restricted: false;
      id: string;
      key: string;
      title: string;
      type: TicketType;
      priority: Priority;
      status: { name: string; category: ColumnCategory };
      assignee: RelatedRow["assignee"];
      href: string;
    };

export type IssueLinkView = { linkId: string; kind: LinkKind; issue: RelatedIssue };

export type IssueRelations = {
  parent: RelatedIssue | null;
  children: RelatedIssue[];
  childProgress: { done: number; total: number; pct: number };
  links: IssueLinkView[];
  watchers: { id: string; displayName: string; avatarColor: string | null }[];
  watching: boolean;
};

export async function issueRelations(
  ticket: { id: string; parentId: string | null },
  viewer: BoardViewer,
  boardIds: ReadonlySet<string> | "all",
): Promise<IssueRelations> {
  const [parent, children, childTotal, childDone, links, watchers] = await Promise.all([
    ticket.parentId ? prisma.ticket.findUnique({ where: { id: ticket.parentId }, select: relatedSelect }) : null,
    prisma.ticket.findMany({
      where: { parentId: ticket.id },
      select: relatedSelect,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: CHILDREN_SHOWN,
    }),
    prisma.ticket.count({ where: { parentId: ticket.id } }),
    prisma.ticket.count({ where: { parentId: ticket.id, column: { category: "DONE" } } }),
    prisma.ticketLink.findMany({
      where: { OR: [{ fromId: ticket.id }, { toId: ticket.id }] },
      select: { id: true, type: true, fromId: true, toId: true, from: { select: relatedSelect }, to: { select: relatedSelect } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.ticketWatcher.findMany({
      where: { ticketId: ticket.id, user: { isActive: true } },
      select: { user: { select: { id: true, displayName: true, avatarColor: true } } },
      orderBy: { createdAt: "asc" },
      take: 100,
    }),
  ]);

  const related: RelatedRow[] = [
    ...(parent ? [parent] : []),
    ...children,
    ...links.map((l) => (l.fromId === ticket.id ? l.to : l.from)),
  ];
  const visible = await visibleIds(related.map((r) => r.id), viewer);
  const view = (r: RelatedRow): RelatedIssue => {
    const key = issueKey(r.board.key, r.number);
    if (!visible.has(r.id)) return { restricted: true, key };
    return {
      restricted: false,
      id: r.id,
      key,
      title: r.title,
      type: r.type,
      priority: r.priority,
      status: r.column,
      assignee: r.assignee,
      href: ticketHref(r, boardIds),
    };
  };

  const linkViews = links
    .map((l) => {
      const side = linkFromSide(l, ticket.id);
      return { linkId: l.id, kind: side.kind, issue: view(l.fromId === ticket.id ? l.to : l.from) };
    })
    .sort((a, b) => LINK_KIND_ORDER.indexOf(a.kind) - LINK_KIND_ORDER.indexOf(b.kind));

  return {
    parent: parent ? view(parent) : null,
    children: children.map(view),
    childProgress: childProgress(childDone, childTotal),
    links: linkViews,
    watchers: watchers.map((w) => w.user),
    watching: watchers.some((w) => w.user.id === viewer.id),
  };
}

/** Which of these issues the viewer may open (board access, or assigned to it). */
async function visibleIds(ids: string[], viewer: BoardViewer): Promise<Set<string>> {
  const unique = Array.from(new Set(ids));
  if (unique.length === 0) return new Set();
  const rows = await prisma.ticket.findMany({ where: { AND: [{ id: { in: unique } }, ticketAccessWhere(viewer)] }, select: { id: true } });
  return new Set(rows.map((r) => r.id));
}
