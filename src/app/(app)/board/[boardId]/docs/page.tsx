import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { BoardViewHeader } from "@/components/board/BoardViewHeader";
import { DocsProvider } from "@/components/docs/DocActions";
import { DocsHome } from "@/components/docs/DocsHome";
import { DOC_LIST_SELECT } from "@/lib/docs/select";
import { prisma } from "@/lib/prisma";
import { getCachedBoardMeta, getCachedSession } from "@/lib/queries";
import { ToolClosed } from "@/components/shared/ToolClosed";
import { toolIsClosed } from "@/lib/authz/tools";

type Props = { params: Promise<{ boardId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { boardId } = await params;
  const board = await getCachedBoardMeta(boardId);
  return { title: board ? `${board.name} docs — IFlow` : "Docs — IFlow" };
}

/** A board's Docs tab: the documents of the board's project (documents belong to projects, so its boards share them). */
export default async function BoardDocsPage({ params }: Props) {
  if (await toolIsClosed("docs")) return <ToolClosed tool="docs" />;
  const [{ boardId }, session] = await Promise.all([params, getCachedSession()]);
  if (!session?.user) return null;
  const board = await getCachedBoardMeta(boardId);
  if (!board) notFound();
  const [docs, project] = await Promise.all([
    prisma.notebook.findMany({ where: { projectId: board.projectId }, select: DOC_LIST_SELECT, orderBy: { updatedAt: "desc" } }),
    prisma.project.findUnique({ where: { id: board.projectId }, select: { name: true } }),
  ]);
  return (
    <div className="flex flex-col h-full overflow-hidden flex-1">
      <BoardViewHeader board={board} meta={`${docs.length} ${docs.length === 1 ? "document" : "documents"}`} />
      <div className="flex-1 min-h-0 flex">
        <DocsProvider docs={docs} projectId={board.projectId} me={{ id: session.user.id, role: session.user.role }}>
          <DocsHome projectName={project?.name ?? board.name} inBoard />
        </DocsProvider>
      </div>
    </div>
  );
}
