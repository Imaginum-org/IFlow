import { getCachedSession, getCachedUsers, getCachedLabels, getCachedBoard, getCachedActiveProject } from "@/lib/queries";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BoardPageClient } from "./BoardPageClient";
import { BoardSkeleton } from "@/components/shared/Skeletons";
import type { Metadata } from "next";

interface BoardPageProps {
  params: Promise<{ boardId: string }>;
}

export async function generateMetadata({ params }: BoardPageProps): Promise<Metadata> {
  const { boardId } = await params;
  // Uses React.cache() — no duplicate DB call when page() also calls getCachedBoard
  const board = await getCachedBoard(boardId);
  return { title: board ? `${board.name} — IFlow` : "Board — IFlow" };
}

export default async function BoardPage({ params }: BoardPageProps) {
  const { boardId } = await params;

  // Fetch sequentially to prevent Supabase connection pool exhaustion (P1001 error)
  const session = await getCachedSession();
  if (!session?.user) return null;

  // Board + users + labels are independent once we know who is asking —
  // one round-trip instead of three.
  const [board, allUsers, allLabels, activeProject] = await Promise.all([
    getCachedBoard(boardId),
    getCachedUsers(),
    getCachedLabels(),
    // Same cached call as the app layout's sidebar, so no extra query.
    getCachedActiveProject(),
  ]);
  if (!board) notFound();

  // Overdue To-do tickets are moved to Backlog by the sweepOverdueTickets
  // action, which the client calls once on open (BE-02), not during render.

  return (
    <Suspense fallback={<BoardSkeleton />}>
      <BoardPageClient
        board={board}
        columns={board.columns}
        allUsers={allUsers}
        allLabels={allLabels}
        currentUserId={session.user.id}
        currentUserRole={session.user.role}
        inOtherProject={!!activeProject && activeProject.id !== board.projectId}
        activeSprint={board.activeSprint}
      />
    </Suspense>
  );
}
