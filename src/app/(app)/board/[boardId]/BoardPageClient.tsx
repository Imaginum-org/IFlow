"use client";

import { AnimatePresence, MotionConfig } from "framer-motion";
import { useUIStore } from "@/stores/ui.store";
import { BoardCanvas, type BoardCanvasHandle } from "@/components/board/BoardCanvas";
import type { TicketFull } from "@/components/board/TicketPanel";
import dynamic from "next/dynamic";
import { PanelSkeleton } from "@/components/shared/Skeletons";
import { useState, useEffect, useMemo, useRef } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { pingPresence } from "@/server/actions/ping";
import { setProjectCookie } from "@/app/(app)/actions";
import { Plus, Search, Settings2, X } from "lucide-react";
import { BoardSettingsDialog } from "@/components/board/BoardSettingsDialog";
import { CREATE_ISSUE_EVENT } from "@/components/board/CreateIssueDialog";
import { stageOf } from "@/components/shared/StatusGlyphs";
import { Badge, Button, Input, Progress, Select } from "@/components/ui";
import { getBoardFingerprint, sweepOverdueTickets } from "@/server/actions/board.actions";
import { toast } from "sonner";
import type { Board, Column, Ticket, User, Label } from "@prisma/client";
import { avatarTextColor } from "@/components/shared/avatar-text";
import { useClock } from "@/components/shared/clock";

// Ticket panel (tiptap-free but form-heavy) loads on first open, not with the board
const TicketPanel = dynamic(
  () => import("@/components/board/TicketPanel").then((m) => m.TicketPanel),
  { ssr: false, loading: () => <PanelSkeleton /> }
);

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
}

export function BoardPageClient({
  board,
  columns,
  allUsers,
  allLabels,
  currentUserId,
  currentUserRole,
  inOtherProject = false,
}: BoardPageClientProps) {
  const { openTicketId, setOpenTicketId, closeTicketPanel } = useUIStore();
  const boardQuery = useUIStore((st) => st.boardQuery);
  const boardSettings = useUIStore((st) => st.boardSettings);
  const setBoardSettings = useUIStore((st) => st.setBoardSettings);
  // Same rule as the server (boardManageDecision): the page only renders for people who can
  // open the board, so here a Manager always has access.
  const canManage = currentUserRole === "ADMIN" || currentUserRole === "MANAGER";
  // The settings dialog belongs to this board: close it when leaving.
  useEffect(() => () => setBoardSettings(null), [board.id, setBoardSettings]);
  const setBoardQuery = useUIStore((st) => st.setBoardQuery);
  const filterAssigneeId = useUIStore((st) => st.filterAssigneeId);
  const filterPriority = useUIStore((st) => st.filterPriority);
  const setFilter = useUIStore((st) => st.setFilter);
  const clearFilters = useUIStore((st) => st.clearFilters);
  const filtersActive = boardQuery !== "" || filterAssigneeId !== "all" || filterPriority !== "all";
  const [openTicketData, setOpenTicketData] = useState<TicketFull | null>(null);
  const [isLoadingTicket, setIsLoadingTicket] = useState(false);
  const [ticketError, setTicketError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const searchParams = useSearchParams();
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

  // A ticket id left open on another board must never leak into this one.
  useEffect(() => {
    closeTicketPanel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.id]);

  // Deep link support: /board/[id]?ticket=xxx (calendar, my-tasks, notifications, shared links)
  useEffect(() => {
    const ticketParam = searchParams.get("ticket");
    if (ticketParam && ticketParam !== useUIStore.getState().openTicketId) {
      setOpenTicketId(ticketParam);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Keep ?ticket= in the address bar while a ticket is open, so the link can be copied
  // and a refresh reopens it. history.replaceState updates useSearchParams without a
  // server round-trip (no board re-render).
  const prevOpenRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevOpenRef.current;
    prevOpenRef.current = openTicketId;
    const url = new URL(window.location.href);
    const current = url.searchParams.get("ticket");
    if (openTicketId) {
      if (current === openTicketId) return;
      url.searchParams.set("ticket", openTicketId);
    } else {
      if (!prev || !current) return;
      url.searchParams.delete("ticket");
    }
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, [openTicketId]);

  // Fetch full ticket data when panel opens (race-safe: only the latest
  // request may write state, and error payloads never reach the panel).
  useEffect(() => {
    if (!openTicketId) {
      setOpenTicketData(null);
      setTicketError(null);
      return;
    }
    const requestId = ++requestIdRef.current;
    setIsLoadingTicket(true);
    setTicketError(null);
    fetch(`/api/tickets/${openTicketId}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 404 ? "Issue not found" : "Couldn't load issue");
        return (await r.json()) as TicketFull;
      })
      .then((data: TicketFull) => {
        if (requestIdRef.current !== requestId) return;
        setOpenTicketData(data);
        setIsLoadingTicket(false);
      })
      .catch((err) => {
        if (requestIdRef.current !== requestId) return;
        setOpenTicketData(null);
        setTicketError(err instanceof Error ? err.message : "Couldn't load issue");
        setIsLoadingTicket(false);
      });
  }, [openTicketId]);

  const allColumns = columns.map((c) => ({ id: c.id, name: c.name, order: c.order }));

  // Online = last seen within 5 minutes. Measured against useClock(), not
  // Date.now(): someone crossing the 5-minute mark between the server render
  // and hydration would otherwise change the "N online" text and fail hydration.
  const fiveMinutesAgo = clock ? clock.now - 5 * 60 * 1000 : Infinity;
  const onlineUsers = allUsers.filter((u) => u.lastSeenAt && new Date(u.lastSeenAt).getTime() >= fiveMinutesAgo);
  const onlineIds = new Set(onlineUsers.map((u) => u.id));
  // Everyone active can be given work (Admins included), so everyone active is a filterable face.
  const filterableUsers = allUsers.filter((u) => u.isActive !== false);

  // ticketCount is the real total (Done columns arrive one page at a time).
  const countOf = (c: ColumnWithTickets) => (c as ColumnWithTickets & { ticketCount?: number }).ticketCount ?? c.tickets.length;
  const totalTickets = columns.reduce((n, c) => n + countOf(c), 0);
  const doneCol = columns.find((c) => stageOf(c) === "done");
  const doneCount = doneCol ? countOf(doneCol) : 0;
  const donePct = totalTickets > 0 ? Math.round((doneCount / totalTickets) * 100) : 0;

  return (
    <MotionConfig reducedMotion="user">
    <div className="flex flex-col h-full overflow-hidden flex-1">
      {/* Board header: identity · progress · filters · presence */}
      <header className="flex-shrink-0 border-b border-surface-border px-4 sm:px-6 pt-5 pb-3 space-y-3.5">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
          <h2 className="page-title truncate">{board.name}</h2>
          <span className="text-sm text-muted-foreground tabular-nums">
            <span className="font-medium text-foreground/80" title={`Issues on this board are numbered ${board.key}-1, ${board.key}-2…`}>
              {board.key}
            </span>
            <span aria-hidden="true"> / </span>
            {totalTickets} issue{totalTickets === 1 ? "" : "s"}
          </span>
          <span className="ml-auto flex items-center gap-1.5 self-center">
            {canManage && (
              <Button size="sm" onClick={() => setBoardSettings({})}>
                <Settings2 size={14} />
                Board settings
              </Button>
            )}
            <Button size="sm" variant="primary" onClick={() => window.dispatchEvent(new CustomEvent(CREATE_ISSUE_EVENT, { detail: { boardId: board.id } }))} className="sm:hidden">
              <Plus size={14} />
              Create
            </Button>
          </span>
          {board.description && <p className="basis-full text-sm text-muted-foreground truncate max-w-[560px]">{board.description}</p>}
        </div>

        {/* Filters: hide cards that don't match — drag & drop is unaffected */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Assignee quick filter: click a face to see only their cards */}
          {filterableUsers.length > 0 && (
            <div className="hidden lg:flex items-center gap-1 pr-2 mr-1 border-r border-surface-border" role="group" aria-label="Quick filter by assignee">
              {filterableUsers.slice(0, 8).map((u) => {
                const on = filterAssigneeId === u.id;
                const dimmed = filterAssigneeId !== "all" && !on;
                return (
                  <button
                    key={u.id}
                    onClick={() => setFilter("filterAssigneeId", on ? "all" : u.id)}
                    aria-pressed={on}
                    title={on ? `Showing ${u.displayName}'s cards — click to clear` : `Only ${u.displayName}'s cards`}
                    className={`relative w-7 h-7 rounded-full flex items-center justify-center text-2xs font-semibold text-white transition-[opacity,box-shadow] ${
                      on ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : "hover:ring-2 hover:ring-foreground/20"
                    } ${dimmed ? "opacity-35 hover:opacity-80" : ""}`}
                    style={{ background: u.avatarColor, color: avatarTextColor(u.avatarColor) }}
                  >
                    {u.displayName.split(" ").slice(0, 2).map((w) => w[0]).join("").toUpperCase()}
                    {onlineIds.has(u.id) && <span className="absolute -bottom-px -right-px w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-background" />}
                  </button>
                );
              })}
            </div>
          )}
          <div className="relative w-full sm:w-60">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <Input value={boardQuery} onChange={(e) => setBoardQuery(e.target.value)} placeholder="Filter cards…" className="pl-8" aria-label="Filter cards" />
          </div>
          <Select value={filterAssigneeId} onChange={(e) => setFilter("filterAssigneeId", e.target.value)} className="flex-1 sm:flex-none sm:!w-auto min-w-[130px]" aria-label="Filter by assignee">
            <option value="all">All assignees</option>
            <option value={currentUserId}>Assigned to me</option>
            <option value="unassigned">Unassigned</option>
            {allUsers
              .filter((u) => u.id !== currentUserId && u.isActive !== false)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.displayName}
                </option>
              ))}
          </Select>
          <Select value={filterPriority} onChange={(e) => setFilter("filterPriority", e.target.value)} className="flex-1 sm:flex-none sm:!w-auto min-w-[120px]" aria-label="Filter by priority">
            <option value="all">All priorities</option>
            {["URGENT", "HIGH", "MEDIUM", "LOW"].map((p) => (
              <option key={p} value={p}>
                {p[0] + p.slice(1).toLowerCase()}
              </option>
            ))}
          </Select>
          {filtersActive && (
            <button onClick={clearFilters} className="h-8 px-2 rounded-lg flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors">
              <X size={13} /> Clear
            </button>
          )}

          <div className="ml-auto flex items-center gap-5">
            <div className="hidden md:flex items-center gap-2" title={`${doneCount} of ${totalTickets} done`}>
              <Progress value={donePct} tone="success" className="w-24 !h-1" />
              <span className="text-xs text-muted-foreground tabular-nums">{donePct}% done</span>
            </div>

            {onlineUsers.length > 0 && (
              <div className="flex items-center gap-2 lg:hidden">
                <div className="flex -space-x-1.5">
                  {onlineUsers.slice(0, 5).map((user) => (
                    <div key={user.id} className="relative" title={`${user.displayName} · online`}>
                      <div className="w-6 h-6 rounded-full flex items-center justify-center text-2xs text-white font-semibold ring-2 ring-background" style={{ backgroundColor: user.avatarColor, color: avatarTextColor(user.avatarColor) }}>
                        {user.displayName.charAt(0)}
                      </div>
                    </div>
                  ))}
                </div>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {onlineUsers.length} online
                </span>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Kanban canvas */}
      <div className="flex-1 overflow-hidden relative">
        <BoardCanvas
          ref={canvasRef}
          board={board}
          columns={columns}
          currentUserId={currentUserId}
          canEditColumns={canManage}
        />
      </div>

      {canManage && boardSettings && (
        <BoardSettingsDialog
          board={{ id: board.id, name: board.name, key: board.key, description: board.description }}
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

      {/* Ticket panel slide-over */}
      <AnimatePresence>
        {openTicketId && openTicketData && !isLoadingTicket && (
          <TicketPanel
            key={openTicketData.id}
            ticket={openTicketData}
            allUsers={allUsers}
            allLabels={allLabels}
            allColumns={allColumns}
            currentUserId={currentUserId}
            currentUserRole={currentUserRole}
            boardMemberIds={boardMemberIds}
            onCommentCountChange={(ticketId, delta) => canvasRef.current?.adjustCommentCount(ticketId, delta)}
          />
        )}
      </AnimatePresence>

      {/* Loading indicator while ticket data is being fetched */}
      <AnimatePresence>
        {openTicketId && isLoadingTicket && (
          <div className="fixed inset-y-0 right-0 w-full sm:w-[min(880px,100vw)] bg-surface-elevated border-l border-surface-border flex items-center justify-center z-40">
            <div className="flex flex-col items-center gap-3 text-muted-foreground">
              <div className="w-5 h-5 border-2 border-muted-foreground/25 border-t-muted-foreground rounded-full animate-spin" />
              <p className="text-sm">Loading issue…</p>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Load error (e.g. deleted ticket) — never render an error payload as a ticket */}
      <AnimatePresence>
        {openTicketId && ticketError && !isLoadingTicket && (
          <div className="fixed inset-y-0 right-0 w-full sm:w-[min(880px,100vw)] bg-surface-elevated border-l border-surface-border flex items-center justify-center z-40 p-6">
            <div className="flex flex-col items-center gap-3 text-center">
              <p className="text-sm font-semibold text-foreground">{ticketError}</p>
              <p className="text-xs text-muted-foreground">It may have been deleted or you may not have access.</p>
              <Button onClick={closeTicketPanel} className="mt-1">
                Close
              </Button>
            </div>
          </div>
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}
