import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getExtraAssigneesMap } from "@/lib/assignees";
import { accessibleBoardIds, ticketAccessWhere, ticketHref, viewerOf } from "@/lib/authz/boards";
import { beforeTimeCursorWhere, decodeTimeCursor, encodeTimeCursor, olderPageOf, type TimeCursor } from "@/lib/board/cursor";
import { issueRelations } from "@/lib/board/relations";
import { issueDevelopment } from "@/lib/github-app/development";
import { NextResponse } from "next/server";

/** The ticket panel shows the newest of these; totals tell it whether there are more. */
const COMMENTS_LIMIT = 100;
const ACTIVITY_LIMIT = 50;

const authorSelect = { select: { id: true, displayName: true, avatarColor: true } } as const;
const activityUserSelect = { select: { id: true, displayName: true } } as const;

/**
 * Older comments and/or activity: GET ?commentsBefore=<cursor>&activityBefore=<cursor>.
 * Each list given a cursor returns the next older page (same size as the first
 * load), oldest-first, with the cursor for the page after it (null at the start).
 */
async function olderPages(ticketId: string, commentsBefore: TimeCursor | null, activityBefore: TimeCursor | null) {
  const [comments, activity] = await Promise.all([
    commentsBefore
      ? prisma.comment.findMany({
          where: { ticketId, ...beforeTimeCursorWhere(commentsBefore) },
          include: { author: authorSelect },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: COMMENTS_LIMIT + 1,
        })
      : null,
    activityBefore
      ? prisma.activityLog.findMany({
          where: { ticketId, ...beforeTimeCursorWhere(activityBefore) },
          include: { user: activityUserSelect },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: ACTIVITY_LIMIT + 1,
        })
      : null,
  ]);
  const out: Record<string, unknown> = {};
  if (comments) {
    const page = olderPageOf(comments, COMMENTS_LIMIT);
    out.comments = page.items.reverse();
    out.commentsNextCursor = page.nextCursor;
  }
  if (activity) {
    const page = olderPageOf(activity, ACTIVITY_LIMIT);
    out.activityLogs = page.items.reverse();
    out.activityNextCursor = page.nextCursor;
  }
  return out;
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ ticketId: string }> }
) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { ticketId } = await params;
  const viewer = viewerOf(session.user);

  const url = new URL(req.url);
  const rawComments = url.searchParams.get("commentsBefore");
  const rawActivity = url.searchParams.get("activityBefore");
  if (rawComments !== null || rawActivity !== null) {
    const commentsBefore = rawComments !== null ? decodeTimeCursor(rawComments) : null;
    const activityBefore = rawActivity !== null ? decodeTimeCursor(rawActivity) : null;
    if ((rawComments !== null && !commentsBefore) || (rawActivity !== null && !activityBefore)) {
      return NextResponse.json({ error: "Invalid cursor" }, { status: 400 });
    }
    // Same access check (and the same 404) as the full load.
    const allowed = await prisma.ticket.findFirst({
      where: { id: ticketId, ...ticketAccessWhere(viewer) },
      select: { id: true },
    });
    if (!allowed) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(await olderPages(allowed.id, commentsBefore, activityBefore));
  }

  // Same 404 for "no such ticket" and "no access to its board", so ids can't be probed.
  const ticket = await prisma.ticket.findFirst({
    where: { id: ticketId, ...ticketAccessWhere(viewer) },
    include: {
      assignee: { select: { id: true, displayName: true, avatarColor: true } },
      createdBy: { select: { id: true, displayName: true, avatarColor: true } },
      labels: { select: { id: true, name: true, color: true } },
      column: { select: { id: true, name: true, category: true } },
      board: { select: { id: true, name: true, key: true, type: true } },
      sprint: { select: { id: true, name: true, state: true } },
      fixVersion: { select: { id: true, name: true, status: true } },
      attachments: {
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, url: true, bytes: true, contentType: true, resourceType: true, createdAt: true, uploader: { select: { id: true, displayName: true } } },
      },
      // The latest work logs (the total comes from an aggregate below).
      workLogs: {
        orderBy: [{ startedAt: "desc" }, { id: "desc" }],
        take: 20,
        select: { id: true, minutes: true, startedAt: true, note: true, user: { select: { id: true, displayName: true, avatarColor: true } } },
      },
      // Newest first so `take` keeps the latest; reversed below to read oldest-first (BE-13).
      comments: {
        include: { author: authorSelect },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: COMMENTS_LIMIT,
      },
      activityLogs: {
        include: { user: activityUserSelect },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: ACTIVITY_LIMIT,
      },
      _count: { select: { comments: true, activityLogs: true } },
    },
  });

  if (!ticket) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Attach multi-assignees additively (fail-soft until migration is applied).
  const [extrasMap, boardIds] = await Promise.all([
    getExtraAssigneesMap([ticket.id]),
    accessibleBoardIds(viewer.id, viewer.role),
  ]);
  // Parent, children, links and watchers (W2); related issues the viewer can't open show only their key.
  // Development: GitHub pull requests, branches and commits that mention the issue.
  const [relations, development] = await Promise.all([issueRelations(ticket, viewer, boardIds), issueDevelopment(ticket.id)]);
  const boardAccess = boardIds === "all" || boardIds.has(ticket.boardId);
  // The board's columns (status picker from any list) and open sprints (W4), for people who can open it.
  const [boardColumns, boardSprints, boardVersions, spent] = boardAccess
    ? await Promise.all([
        prisma.column.findMany({ where: { boardId: ticket.boardId }, orderBy: { order: "asc" }, select: { id: true, name: true, order: true, category: true } }),
        ticket.board.type === "SCRUM"
          ? prisma.sprint.findMany({
              where: { boardId: ticket.boardId, state: { not: "CLOSED" } },
              orderBy: [{ state: "asc" }, { createdAt: "asc" }],
              select: { id: true, name: true, state: true },
            })
          : Promise.resolve([]),
        // Releases an issue can be put in (archived ones are hidden).
        prisma.version.findMany({
          where: { boardId: ticket.boardId, status: { not: "ARCHIVED" } },
          orderBy: [{ status: "asc" }, { releaseDate: { sort: "asc", nulls: "last" } }, { name: "asc" }],
          select: { id: true, name: true, status: true },
        }),
        prisma.workLog.aggregate({ where: { ticketId: ticket.id }, _sum: { minutes: true } }),
      ])
    : [[], [], [], await prisma.workLog.aggregate({ where: { ticketId: ticket.id }, _sum: { minutes: true } })];

  const { _count, comments, activityLogs, ...rest } = ticket;
  // Cursor for the next older page: the oldest row shown, when there are more (rows are newest-first here).
  const olderCursor = (rows: { createdAt: Date; id: string }[], total: number) =>
    total > rows.length && rows.length > 0 ? encodeTimeCursor(rows[rows.length - 1]) : null;
  const commentsNextCursor = olderCursor(comments, _count.comments);
  const activityNextCursor = olderCursor(activityLogs, _count.activityLogs);
  return NextResponse.json({
    ...rest,
    // Where links to this ticket should go: its board, or My Tasks for an assignee without board access.
    href: ticketHref(ticket, boardIds),
    comments: comments.reverse(),
    activityLogs: activityLogs.reverse(),
    commentsTotal: _count.comments,
    activityTotal: _count.activityLogs,
    commentsNextCursor,
    activityNextCursor,
    extraAssignees: (extrasMap.get(ticket.id) ?? []).map((user) => ({ user })),
    ...relations,
    // Whether the viewer can open the board (picking a parent needs it).
    boardAccess,
    boardColumns,
    boardSprints,
    boardVersions,
    timeSpentMinutes: spent._sum.minutes ?? 0,
    development,
  });
}
