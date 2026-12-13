import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { Metadata } from "next";
import { getCachedBoardMeta, getCachedLabels, getCachedSession, getCachedUsers } from "@/lib/queries";
import { viewerOf } from "@/lib/authz/boards";
import { activeFilterCount, parseFilters } from "@/lib/issues/filters";
import { listIssues } from "@/lib/issues/query";
import { BoardViewHeader } from "@/components/board/BoardViewHeader";
import { IssueList } from "@/components/issues/IssueList";

type Props = { params: Promise<{ boardId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { boardId } = await params;
  const board = await getCachedBoardMeta(boardId);
  return { title: board ? `${board.name} list — IFlow` : "List — IFlow" };
}

/** A board's List tab (W3): every issue of the board as rows, with filters in the address. */
export default async function BoardListPage({ params, searchParams }: Props) {
  const [{ boardId }, sp, session] = await Promise.all([params, searchParams, getCachedSession()]);
  if (!session?.user) return null;
  const board = await getCachedBoardMeta(boardId);
  if (!board) notFound();
  const filters = parseFilters(sp);
  const [list, users, labels] = await Promise.all([
    listIssues({ viewer: viewerOf(session.user), filters, scope: { boardId: board.id }, withTotal: true }),
    getCachedUsers(),
    getCachedLabels(),
  ]);
  return (
    <div className="flex flex-col h-full overflow-hidden flex-1">
      <BoardViewHeader board={board} meta={`${list.total ?? list.rows.length} issue${list.total === 1 ? "" : "s"}${activeFilterCount(filters) ? (list.total === 1 ? " matches" : " match") : ""}`} />
      <Suspense>
        <IssueList
          rows={list.rows}
          total={list.total}
          hasMore={list.hasMore}
          board={{ id: board.id, key: board.key, type: board.type }}
          columns={board.columns}
          sprints={board.sprints}
          users={users}
          labels={labels}
          boardMemberIds={board.members.map((m) => m.id)}
          currentUserId={session.user.id}
          currentUserRole={session.user.role}
        />
      </Suspense>
    </div>
  );
}
