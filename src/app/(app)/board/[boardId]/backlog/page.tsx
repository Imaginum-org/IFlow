import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { getCachedBoardMeta, getCachedLabels, getCachedSession, getCachedUsers } from "@/lib/queries";
import { canManageBoard, viewerOf } from "@/lib/authz/boards";
import { prisma } from "@/lib/prisma";
import { issueRowSelect, toIssueRow } from "@/lib/issues/query";
import { BoardViewHeader } from "@/components/board/BoardViewHeader";
import { BacklogView } from "@/components/sprints/BacklogView";

type Props = { params: Promise<{ boardId: string }> };

/** Most issues the backlog shows at once; past this the list view (filters) is the better tool. */
const BACKLOG_LIMIT = 500;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { boardId } = await params;
  const board = await getCachedBoardMeta(boardId);
  return { title: board ? `${board.name} backlog — IFlow` : "Backlog — IFlow" };
}

/**
 * A board's Backlog tab (W4). Scrum: the active and future sprints, then the backlog, in rank
 * order; drag issues to rank them and plan them into sprints. Kanban: open issues in rank order.
 * Epics and sub-tasks aren't planned on their own, so they aren't listed.
 */
export default async function BacklogPage({ params }: Props) {
  const [{ boardId }, session] = await Promise.all([params, getCachedSession()]);
  if (!session?.user) return null;
  const board = await getCachedBoardMeta(boardId);
  if (!board) notFound();
  const scrum = board.type === "SCRUM";
  const openSprints = board.sprints.filter((s) => s.state !== "CLOSED");

  const where: Prisma.TicketWhereInput = {
    boardId: board.id,
    type: { notIn: ["EPIC", "SUBTASK"] },
    OR: scrum
      ? [
          { sprintId: { in: openSprints.map((s) => s.id) } },
          // The backlog: unplanned open work, and anything reopened after its sprint was completed.
          { sprintId: null, column: { category: { not: "DONE" } } },
          { sprint: { state: "CLOSED" }, column: { category: { not: "DONE" } } },
        ]
      : [{ column: { category: { not: "DONE" } } }],
  };
  const [raw, total, users, labels, canManage] = await Promise.all([
    prisma.ticket.findMany({ where, orderBy: [{ rank: "asc" }, { id: "asc" }], select: issueRowSelect, take: BACKLOG_LIMIT }),
    prisma.ticket.count({ where }),
    getCachedUsers(),
    getCachedLabels(),
    canManageBoard(viewerOf(session.user), board.id),
  ]);

  return (
    <div className="flex flex-col h-full overflow-hidden flex-1">
      <BoardViewHeader board={board} meta={scrum ? "Backlog and sprints" : `${total} open issue${total === 1 ? "" : "s"}`} />
      <Suspense>
        <BacklogView
          board={{ id: board.id, key: board.key, type: board.type, sprintLengthDays: board.sprintLengthDays }}
          sprints={openSprints}
          rows={raw.map(toIssueRow)}
          truncated={total > raw.length ? total : null}
          canManage={canManage}
          users={users}
          labels={labels}
          columns={board.columns}
          boardMemberIds={board.members.map((m) => m.id)}
          currentUserId={session.user.id}
          currentUserRole={session.user.role}
        />
      </Suspense>
    </div>
  );
}
