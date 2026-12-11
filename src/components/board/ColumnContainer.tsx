"use client";

import { memo, useMemo, useState } from "react";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useDroppable } from "@dnd-kit/core";

import type { Board, Column, Ticket, User, Label } from "@prisma/client";
import { TicketCard } from "./TicketCard";
import { QuickAddInput } from "./QuickAddInput";
import { Plus, AlertTriangle, Settings2, Loader2 } from "lucide-react";
import { ColumnSettingsDialog } from "./ColumnSettingsDialog";
import { StageIcon, stageOf } from "@/components/shared/StatusGlyphs";
import { useUIStore } from "@/stores/ui.store";
import { matchesBoardFilters } from "./board-dnd";

type ExtraAssignee = { user: Pick<User, "id" | "displayName" | "avatarColor"> };

type TicketWithRelations = Ticket & {
  assignee: Pick<User, "id" | "displayName" | "avatarColor"> | null;
  extraAssignees?: ExtraAssignee[];
  labels: Pick<Label, "id" | "name" | "color">[];
  _count: { comments: number };
};

type ColumnWithTickets = Column & {
  tickets: TicketWithRelations[];
  ticketCount?: number;
  nextCursor?: string | null;
};

interface ColumnContainerProps {
  column: ColumnWithTickets;
  board: Board;
  currentUserId: string;
  canEditColumns?: boolean;
  /** Loads the next page of a paged (Done) column. */
  onLoadMore?: (columnId: string) => void;
  loadingMore?: boolean;
}

export const ColumnContainer = memo(function ColumnContainer({ column, board, currentUserId, canEditColumns, onLoadMore, loadingMore = false }: ColumnContainerProps) {
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  const query = useUIStore((s) => s.boardQuery);
  const assigneeId = useUIStore((s) => s.filterAssigneeId);
  const priority = useUIStore((s) => s.filterPriority);
  // Filter here, not per card: hidden cards are neither rendered nor sortable.
  const visibleTickets = useMemo(
    () => column.tickets.filter((t) => matchesBoardFilters(t, { query, assigneeId, priority })),
    [column.tickets, query, assigneeId, priority]
  );
  const ticketIds = useMemo(() => visibleTickets.map((t) => t.id), [visibleTickets]);
  const filteredOut = column.tickets.length - visibleTickets.length;
  // The column's real total: Done columns hold only the pages loaded so far.
  const ticketCount = column.ticketCount ?? column.tickets.length;
  const notLoaded = Math.max(0, ticketCount - column.tickets.length);
  const hasMore = !!column.nextCursor;
  const overWipLimit = column.wipLimit !== null && column.wipLimit !== undefined && ticketCount > column.wipLimit;

  return (
    <div className="board-column flex flex-col gap-2">
      {/* Column header */}
      <div className="flex items-center justify-between h-8 pl-2 pr-1">
        <div className="flex items-center gap-2 min-w-0">
          <StageIcon stage={stageOf(column)} />
          <h3 className="text-sm font-medium text-foreground truncate">{column.name}</h3>
          <span
            className={`text-xs tabular-nums ${overWipLimit ? "text-warning font-medium" : "text-muted-foreground"}`}
            title={column.wipLimit ? `WIP limit ${column.wipLimit}` : undefined}
          >
            {ticketCount}
            {column.wipLimit ? ` / ${column.wipLimit}` : ""}
          </span>
          {overWipLimit && (
            <span title="WIP limit exceeded">
              <AlertTriangle size={12} className="text-amber-500 flex-shrink-0" />
            </span>
          )}
        </div>

        <div className="flex items-center">
          {canEditColumns && (
            <button
              onClick={() => setShowSettings(true)}
              className="h-6 w-6 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
              aria-label={`Column settings for ${column.name}`}
              title="Column settings"
            >
              <Settings2 size={14} />
            </button>
          )}
          <button
            onClick={() => setShowQuickAdd(true)}
            className="h-6 w-6 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
            aria-label={`Add ticket to ${column.name}`}
            title="Add ticket"
          >
            <Plus size={15} />
          </button>
        </div>
      </div>
      {showSettings && <ColumnSettingsDialog column={column} onClose={() => setShowSettings(false)} />}

      {/* Tickets lane */}
      <div
        ref={setNodeRef}
        className={`flex-1 overflow-y-auto no-scrollbar flex flex-col gap-1.5 min-h-[120px] rounded-xl p-1.5 transition-colors border ${
          isOver ? "bg-primary/[0.05] border-dashed border-primary/40" : "bg-foreground/[0.025] border-transparent"
        }`}
      >
        <SortableContext items={ticketIds} strategy={verticalListSortingStrategy}>
          {visibleTickets.map((ticket) => (
            <TicketCard key={ticket.id} ticket={ticket} />
          ))}
        </SortableContext>

        {hasMore && onLoadMore && (
          <button
            type="button"
            onClick={() => onLoadMore(column.id)}
            disabled={loadingMore}
            aria-busy={loadingMore}
            className="mt-1 flex items-center justify-center gap-1.5 h-8 rounded-lg border border-dashed border-surface-border text-xs text-muted-foreground hover:text-foreground hover:border-foreground/25 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:shadow-focus"
          >
            {loadingMore ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : null}
            {loadingMore ? "Loading…" : `Show more (${notLoaded} older)`}
          </button>
        )}

        {visibleTickets.length === 0 && !hasMore && !showQuickAdd && !isOver && (
          <div className="flex flex-col items-center justify-center py-8 px-3 text-center">
            {filteredOut > 0 ? (
              <p className="text-xs text-muted-foreground">{filteredOut} hidden by filters</p>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">No issues</p>
                <p className="text-xs text-tertiary mt-0.5">Drag a card here</p>
              </>
            )}
          </div>
        )}

        {showQuickAdd && (
          <QuickAddInput
            boardId={board.id}
            columnId={column.id}
            onClose={() => setShowQuickAdd(false)}
          />
        )}
      </div>

      {/* Create affordance */}
      {!showQuickAdd && (
        <button
          onClick={() => setShowQuickAdd(true)}
          className="flex items-center gap-1.5 h-8 px-2 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors w-full"
        >
          <Plus size={14} />
          New issue
        </button>
      )}
    </div>
  );
});
