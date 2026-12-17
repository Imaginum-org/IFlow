import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getCachedBoardMeta, getCachedLabels, getCachedSession, getCachedUsers } from "@/lib/queries";
import { prisma } from "@/lib/prisma";
import { BoardViewHeader } from "@/components/board/BoardViewHeader";
import { TimelineView, type TimelineIssue } from "@/components/board/TimelineView";

type Props = { params: Promise<{ boardId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { boardId } = await params;
  const board = await getCachedBoardMeta(boardId);
  return { title: board ? `${board.name} timeline — IFlow` : "Timeline — IFlow" };
}

/** At most this many issues on the chart (epics first, then by backlog order). */
const LIMIT = 1000;

/** A board's Timeline tab (Jira's roadmap): epics and their issues as bars from start to due date. */
export default async function BoardTimelinePage({ params }: Props) {
  const [{ boardId }, session] = await Promise.all([params, getCachedSession()]);
  if (!session?.user) return null;
  const board = await getCachedBoardMeta(boardId);
  if (!board) notFound();

  const [rows, users, labels] = await Promise.all([
    prisma.ticket.findMany({
      where: { boardId: board.id, type: { not: "SUBTASK" } },
      orderBy: [{ rank: "asc" }, { number: "asc" }],
      take: LIMIT,
      select: {
        id: true,
        number: true,
        title: true,
        type: true,
        startDate: true,
        dueDate: true,
        parentId: true,
        columnId: true,
        assignee: { select: { displayName: true, avatarColor: true } },
      },
    }),
    getCachedUsers(),
    getCachedLabels(),
  ]);
  const categoryOf = new Map(board.columns.map((c) => [c.id, c.category]));
  const issues: TimelineIssue[] = rows.map((r) => ({
    id: r.id,
    key: `${board.key}-${r.number}`,
    title: r.title,
    type: r.type,
    startDate: r.startDate?.toISOString() ?? null,
    dueDate: r.dueDate?.toISOString() ?? null,
    parentId: r.parentId,
    category: categoryOf.get(r.columnId) ?? "TODO",
    assignee: r.assignee,
  }));

  return (
    <div className="flex flex-col h-full overflow-hidden flex-1">
      <BoardViewHeader board={board} meta={`${issues.filter((i) => i.type === "EPIC").length} epics`} />
      <TimelineView
        board={{ id: board.id, key: board.key }}
        issues={issues}
        columns={board.columns}
        users={users}
        labels={labels}
        boardMemberIds={board.members.map((m) => m.id)}
        currentUserId={session.user.id}
        currentUserRole={session.user.role}
      />
    </div>
  );
}
