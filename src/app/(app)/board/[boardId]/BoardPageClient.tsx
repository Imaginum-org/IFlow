"use client";

import { MotionConfig } from "framer-motion";
import { useUIStore } from "@/stores/ui.store";
import { BoardCanvas, type BoardCanvasHandle } from "@/components/board/BoardCanvas";
import { IssuePanelHost } from "@/components/board/IssuePanelHost";
import { BoardViewHeader } from "@/components/board/BoardViewHeader";
import { BoardToolbar } from "@/components/board/BoardToolbar";
import { SprintStrip, type ActiveSprint } from "@/components/sprints/SprintStrip";
import { useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { pingPresence } from "@/server/actions/ping";
import { setProjectCookie } from "@/app/(app)/actions";
import { Plus, Settings2 } from "lucide-react";
import { BoardSettingsDialog } from "@/components/board/BoardSettingsDialog";
import { CREATE_ISSUE_EVENT } from "@/components/board/CreateIssueDialog";
import { stageOf } from "@/components/shared/StatusGlyphs";
import { Button } from "@/components/ui";
import { getBoardFingerprint, sweepOverdueTickets } from "@/server/actions/board.actions";
import { toast } from "sonner";
import type { Board, Column, Ticket, User, Label } from "@prisma/client";
import { useClock } from "@/components/shared/clock";

type TicketWithRelations = Ticket & {
  assignee: Pick<User, "id" | "displayName" | "avatarColor"> | null;
  extraAssignees?: { user: Pick<User, "id" | "displayName" | "avatarColor"> }[];
  labels: Pick<Label, "id" | "name" | "color">[];
  _count: { comments: number };
};

type ColumnWithTickets = Column & {
  tickets: TicketWithRelations[];
};

interface BoardPageClientProps {
  board: Board;
  columns: ColumnWithTickets[];
  allUsers: Pick<User, "id" | "displayName" | "avatarColor" | "isActive" | "role" | "lastSeenAt">[];
  allLabels: Pick<Label, "id" | "name" | "color">[];
  currentUserId: string;
  currentUserRole: "ADMIN" | "MANAGER" | "MEMBER";
  /** The board belongs to a project other than the one the sidebar shows (opened from My Tasks, a notification, a link). */
  inOtherProject?: boolean;
  /** Scrum boards: the running sprint, if any (W4). */
  activeSprint?: ActiveSprint | null;
}

export function BoardPageClient({
  board,
  columns,
  allUsers,
  allLabels,
  currentUserId,
  currentUserRole,
  inOtherProject = false,
  activeSprint = null,
}: BoardPageClientProps) {
  const scrum = board.type === "SCRUM";
  const boardSettings = useUIStore((st) => st.boardSettings);
  const setBoardSettings = useUIStore((st) => st.setBoardSettings);
  // Same rule as the server (boardManageDecision): the page only renders for people who can
  // open the board, so here a Manager always has access.
  const canManage = currentUserRole === "ADMIN" || currentUserRole === "MANAGER";
  // The settings dialog belongs to this board: close it when leaving.
  useEffect(() => () => setBoardSettings(null), [board.id, setBoardSettings]);
  const clearFilters = useUIStore((st) => st.clearFilters);
  const router = useRouter();
  const clock = useClock();
  // The panel reports comment changes here so the card's count updates at once.
  const canvasRef = useRef<BoardCanvasHandle>(null);

  // Opened a board from another project: switch the active project to the board's, so the
  // sidebar's board list, Page Tracker, Wiki and Reports match the board on screen.
  useEffect(() => {
    if (!inOtherProject) return;
    let cancelled = false;
    setProjectCookie(board.projectId).then(() => {
      if (!cancelled) router.refresh();
    });
    return () => {
      cancelled = true;
    };
  }, [inOtherProject, board.projectId, router]);

  // Presence ping while the tab is visible (the server writes at most once a minute).
  useEffect(() => {
    const ping = () => document.visibilityState === "visible" && pingPresence();
    ping();
    const interval = setInterval(ping, 60_000);
    document.addEventListener("visibilitychange", ping);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", ping);
    };
  }, []);

  // Live updates: poll a tiny fingerprint every 10s; when a teammate creates,
  // moves, edits, assigns, comments or deletes, refresh so everyone sees it.
  // Skipped while the tab is hidden or a ticket panel is open (the panel has
  // its own fresh fetch, and we never yank the board under an open ticket).
  const fingerprintRef = useRef<string | null>(null);
  useEffect(() => {
    fingerprintRef.current = null;
    let stopped = false;
    const check = async () => {
      if (stopped || document.hidden) return;
      if (useUIStore.getState().openTicketId) return;
      try {
        const res = await getBoardFingerprint(board.id);
        if (stopped || !res.success) return;
        if (fingerprintRef.current === null) {
          fingerprintRef.current = res.data;
          return;
        }
        if (fingerprintRef.current !== res.data) {
          fingerprintRef.current = res.data;
          router.refresh();
        }
      } catch {
        // Poll failures are silent — next tick retries
      }
    };
    check();
    const interval = setInterval(check, 10_000);
    return () => {
      stopped = true;
      clearInterval(interval);
    };
  }, [board.id, router]);

  // Overdue To-do cards move to Backlog once per board open (BE-02). The server logs each
  // move on the card; here a quiet note says why cards changed column.
  useEffect(() => {
    let cancelled = false;
    sweepOverdueTickets({ boardId: board.id })
      .then((res) => {
        if (cancelled || !res.success || res.moved === 0) return;
        toast(
          res.moved === 1 ? "1 overdue card moved to Backlog" : `${res.moved} overdue cards moved to Backlog`,
          { description: "Cards still in To Do after their due date go back to Backlog.", duration: 5000 }
        );
        router.refresh();
      })
      .catch(() => {
        // Not critical: the board is still correct, the sweep runs again next time.
      });
    return () => {
      cancelled = true;
    };
  }, [board.id, router]);

  // Who can open this board, if the server sent it (board.members); the assignee picker uses it.
  const boardMemberIds = useMemo(() => {
    const members = (board as Board & { members?: { id: string }[] }).members;
    return members ? members.map((m) => m.id) : undefined;
  }, [board]);

  // Filters belong to one board — never carry them across boards.
  useEffect(() => {
    clearFilters();
    return () => clearFilters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.id]);

  const allColumns = columns.map((c) => ({ id: c.id, name: c.name, order: c.order }));

  // Online = last seen within 5 minutes. Measured against useClock(), not
  // Date.now(): someone crossing the 5-minute mark between the server render
  // and hydration would otherwise change the "N online" text and fail hydration.
  const fiveMinutesAgo = clock ? clock.now - 5 * 60 * 1000 : Infinity;
  const onlineUsers = allUsers.filter((u) => u.lastSeenAt && new Date(u.lastSeenAt).getTime() >= fiveMinutesAgo);
  const onlineIds = new Set(onlineUsers.map((u) => u.id));
  // Everyone active can be given work (Admins included), so everyone active is a filterable face.
  const filterableUsers = allUsers.filter((u) => u.isActive !== false);
  // Epics for the Epic filter: the board's epic cards, plus epics its cards point at.
  const epics = useMemo(() => {
    const m = new Map<string, { id: string; title: string }>();
    for (const c of columns)
      for (const t of c.tickets as (TicketWithRelations & { parent?: { id: string; title: string; type: string } | null })[]) {
        if (t.type === "EPIC") m.set(t.id, { id: t.id, title: t.title });
        else if (t.parent?.type === "EPIC" && !m.has(t.parent.id)) m.set(t.parent.id, { id: t.parent.id, title: t.parent.title });
      }
    return [...m.values()];
  }, [columns]);

  // ticketCount is the real total (Done columns arrive one page at a time).
  const countOf = (c: ColumnWithTickets) => (c as ColumnWithTickets & { ticketCount?: number }).ticketCount ?? c.tickets.length;
  const totalTickets = columns.reduce((n, c) => n + countOf(c), 0);
  const doneCol = columns.find((c) => stageOf(c) === "done");
  const doneCount = doneCol ? countOf(doneCol) : 0;
  const donePct = totalTickets > 0 ? Math.round((doneCount / totalTickets) * 100) : 0;

  return (
    <MotionConfig reducedMotion="user">
    <div className="flex flex-col h-full overflow-hidden flex-1">
      <BoardViewHeader
        board={board}
        meta={
          <>
            {totalTickets} issue{totalTickets === 1 ? "" : "s"}
            {totalTickets > 0 && (
              <span title={`${doneCount} of ${totalTickets} done`}>
                <span aria-hidden="true"> · </span>
                {donePct}% done
              </span>
            )}
          </>
        }
      >
        {canManage && (
          <Button size="sm" variant="ghost" onClick={() => setBoardSettings({})}>
            <Settings2 size={14} />
            Board settings
          </Button>
        )}
        <Button size="sm" variant="primary" onClick={() => window.dispatchEvent(new CustomEvent(CREATE_ISSUE_EVENT, { detail: { boardId: board.id } }))} className="sm:hidden">
          <Plus size={14} />
          Create
        </Button>
      </BoardViewHeader>

      {scrum && <SprintStrip boardId={board.id} sprint={activeSprint} canManage={canManage} />}

      <div className="flex-shrink-0 px-4 sm:px-6 pt-3">
        <BoardToolbar
          currentUserId={currentUserId}
          people={filterableUsers}
          onlineIds={onlineIds}
          labels={allLabels}
          epics={epics}
        />
      </div>

      {/* Kanban canvas */}
      <div className="flex-1 overflow-hidden relative">
        <BoardCanvas
          ref={canvasRef}
          board={board}
          columns={columns}
          currentUserId={currentUserId}
          canEditColumns={canManage}
          people={allUsers}
        />
      </div>

      {canManage && boardSettings && (
        <BoardSettingsDialog
          board={{ id: board.id, name: board.name, key: board.key, description: board.description, type: board.type, sprintLengthDays: board.sprintLengthDays, githubMoveOnMerge: board.githubMoveOnMerge }}
          columns={columns.map((c) => ({
            id: c.id,
            name: c.name,
            category: c.category,
            wipLimit: c.wipLimit,
            order: c.order,
            count: (c as ColumnWithTickets & { ticketCount?: number }).ticketCount ?? c.tickets.length,
          }))}
          focusColumnId={boardSettings.columnId}
          onClose={() => setBoardSettings(null)}
        />
      )}

      <IssuePanelHost
        scopeKey={board.id}
        allUsers={allUsers}
        allLabels={allLabels}
        allColumns={allColumns}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        boardMemberIds={boardMemberIds}
        onCommentCountChange={(ticketId, delta) => canvasRef.current?.adjustCommentCount(ticketId, delta)}
      />
    </div>
    </MotionConfig>
  );
}
