"use client";

import { memo, useMemo, useState } from "react";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useDroppable } from "@dnd-kit/core";

import type { Board, Column, Ticket, User, Label } from "@prisma/client";
import { TicketCard } from "./TicketCard";
import { QuickAddInput } from "./QuickAddInput";
import { Plus, AlertTriangle, Settings2, Loader2 } from "lucide-react";
import { StageIcon, stageOf, type Stage } from "@/components/shared/StatusGlyphs";
import { Mark } from "@/components/sketch";
import { useUIStore } from "@/stores/ui.store";
import { matchesBoardFilters } from "./board-dnd";
import { useBoardFilters } from "./use-board-filters";
import { cn } from "@/lib/utils";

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

/** Pen colour of a lane's line: the same meaning as its stage icon. */
const STAGE_LINE: Record<Stage, string> = { backlog: "!text-foreground/20", todo: "!text-foreground/30", progress: "!text-marker", review: "!text-primary", done: "!text-emerald-500" };

export const ColumnContainer = memo(function ColumnContainer({ column, board, currentUserId, canEditColumns, onLoadMore, loadingMore = false }: ColumnContainerProps) {
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const setBoardSettings = useUIStore((s) => s.setBoardSettings);
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  const filters = useBoardFilters(currentUserId);
  // Filter here, not per card: hidden cards are neither rendered nor sortable.
  const visibleTickets = useMemo(() => column.tickets.filter((t) => matchesBoardFilters(t, filters)), [column.tickets, filters]);
  const ticketIds = useMemo(() => visibleTickets.map((t) => t.id), [visibleTickets]);
  const filteredOut = column.tickets.length - visibleTickets.length;
  // The column's real total: Done columns hold only the pages loaded so far.
  const ticketCount = column.ticketCount ?? column.tickets.length;
  const notLoaded = Math.max(0, ticketCount - column.tickets.length);
  const hasMore = !!column.nextCursor;
  const overWipLimit = column.wipLimit !== null && column.wipLimit !== undefined && ticketCount > column.wipLimit;

  return (
    // One soft lane per column, header inside (as in Jira): no border, no box around the cards.
    <div
      ref={setNodeRef}
      className={cn(
        "board-column group/lane rounded-2xl bg-surface-base transition-[background-color,box-shadow] duration-150",
        isOver && "bg-primary/[0.06] shadow-[inset_0_0_0_1.5px_hsl(var(--primary)/0.35)]"
      )}
    >
      {/* Column header */}
      <div className="relative flex items-center justify-between h-11 pl-3.5 pr-2 mb-2 shrink-0">
        {/* The lane's line, drawn in its stage colour. */}
        <Mark name="underline" stretch width={3} className={cn("absolute left-3 right-3 bottom-0 h-[7px] w-[calc(100%-1.5rem)]", STAGE_LINE[stageOf(column)])} />
        <div className="flex items-center gap-2 min-w-0">
          <StageIcon stage={stageOf(column)} />
          <h3 className="text-sm font-semibold text-foreground truncate">{column.name}</h3>
          <span
            className={cn(
              "h-[18px] min-w-[18px] px-1.5 rounded-full text-2xs font-semibold tabular-nums inline-flex items-center justify-center",
              overWipLimit ? "bg-amber-500/15 text-warning" : "bg-foreground/[0.06] text-muted-foreground"
            )}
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

        <div className="flex items-center opacity-70 group-hover/lane:opacity-100 focus-within:opacity-100 transition-opacity">
          {canEditColumns && (
            <button
              onClick={() => setBoardSettings({ columnId: column.id })}
              className="h-6 w-6 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-foreground/[0.06] transition-colors"
              aria-label={`Column settings for ${column.name}`}
              title="Column settings"
            >
              <Settings2 size={14} />
            </button>
          )}
          <button
            onClick={() => setShowQuickAdd(true)}
            className="h-6 w-6 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-foreground/[0.06] transition-colors"
            aria-label={`Add an issue to ${column.name}`}
            title="Add issue"
          >
            <Plus size={15} />
          </button>
        </div>
      </div>

      {/* Cards */}
      <div className="flex-1 overflow-y-auto no-scrollbar flex flex-col gap-2 px-2 pt-0.5 pb-2 min-h-[96px]">
        <SortableContext items={ticketIds} strategy={verticalListSortingStrategy}>
          {visibleTickets.map((ticket) => (
            <TicketCard key={ticket.id} ticket={ticket} boardKey={board.key} />
          ))}
        </SortableContext>

        {hasMore && onLoadMore && (
          <button
            type="button"
            onClick={() => onLoadMore(column.id)}
            disabled={loadingMore}
            aria-busy={loadingMore}
            className="mt-1 flex items-center justify-center gap-1.5 h-8 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-foreground/[0.05] transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:shadow-focus"
          >
            {loadingMore ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : null}
            {loadingMore ? "Loading…" : `Show more (${notLoaded} older)`}
          </button>
        )}

        {visibleTickets.length === 0 && !hasMore && !showQuickAdd && !isOver && (
          <div className="flex flex-col items-center justify-center py-6 px-3 text-center">
            {filteredOut > 0 ? (
              <p className="text-xs text-muted-foreground">{filteredOut} hidden by filters</p>
            ) : (
              <>
                <Mark name="down" className="h-8 w-auto !text-tertiary" width={2.2} />
                <p className="note mt-1 text-[15px] text-muted-foreground">Drop issues here</p>
              </>
            )}
          </div>
        )}

        {showQuickAdd ? (
          <QuickAddInput boardId={board.id} columnId={column.id} onClose={() => setShowQuickAdd(false)} />
        ) : (
          <button
            onClick={() => setShowQuickAdd(true)}
            className="flex items-center gap-1.5 h-8 px-2 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-foreground/[0.05] transition-[opacity,background-color,color] w-full lg:opacity-0 lg:group-hover/lane:opacity-100 lg:focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
          >
            <Plus size={14} />
            Create issue
          </button>
        )}
      </div>
    </div>
  );
});
