import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getCachedBoardMeta, getCachedSession } from "@/lib/queries";
import { prisma } from "@/lib/prisma";
import { canManageBoard, viewerOf } from "@/lib/authz/boards";
import { BoardViewHeader } from "@/components/board/BoardViewHeader";
import { ReleasesView, type ReleaseRow } from "@/components/board/ReleasesView";

type Props = { params: Promise<{ boardId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { boardId } = await params;
  const board = await getCachedBoardMeta(boardId);
  return { title: board ? `${board.name} releases — IFlow` : "Releases — IFlow" };
}

/** A board's Releases tab (Jira's versions): what ships when, and how far each release is. */
export default async function BoardReleasesPage({ params }: Props) {
  const [{ boardId }, session] = await Promise.all([params, getCachedSession()]);
  if (!session?.user) return null;
  const board = await getCachedBoardMeta(boardId);
  if (!board) notFound();

  const [versions, counts, canManage] = await Promise.all([
    prisma.version.findMany({
      where: { boardId: board.id },
      orderBy: [{ status: "asc" }, { releaseDate: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      select: { id: true, name: true, description: true, startDate: true, releaseDate: true, status: true, releasedAt: true },
    }),
    prisma.ticket.groupBy({ by: ["fixVersionId", "columnId"], where: { boardId: board.id, fixVersionId: { not: null } }, _count: { _all: true } }),
    canManageBoard(viewerOf(session.user), board.id),
  ]);
  const categoryOf = new Map(board.columns.map((c) => [c.id, c.category]));
  const rows: ReleaseRow[] = versions.map((v) => {
    const mine = counts.filter((c) => c.fixVersionId === v.id);
    const sum = (pred: (cat: string | undefined) => boolean) => mine.filter((c) => pred(categoryOf.get(c.columnId))).reduce((n, c) => n + c._count._all, 0);
    return {
      ...v,
      startDate: v.startDate?.toISOString() ?? null,
      releaseDate: v.releaseDate?.toISOString() ?? null,
      releasedAt: v.releasedAt?.toISOString() ?? null,
      done: sum((c) => c === "DONE"),
      inProgress: sum((c) => c === "IN_PROGRESS" || c === "IN_REVIEW"),
      toDo: sum((c) => c !== "DONE" && c !== "IN_PROGRESS" && c !== "IN_REVIEW"),
    };
  });

  return (
    <div className="flex flex-col h-full overflow-hidden flex-1">
      <BoardViewHeader board={board} meta={`${versions.filter((v) => v.status === "UNRELEASED").length} unreleased`} />
      <ReleasesView boardId={board.id} releases={rows} canManage={canManage} />
    </div>
  );
}
