"use client";

import { useState, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  rectIntersection,
  type Announcements,
  type CollisionDetection,
  type KeyboardCoordinateGetter,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import type { Board, Column, Ticket, User, Label } from "@prisma/client";
import { ColumnContainer } from "./ColumnContainer";
import { TicketCard } from "./TicketCard";
import { moveTicket } from "@/server/actions/ticket.actions";
import { loadMoreColumnTickets } from "@/server/actions/board.actions";
import { appendPage, carryCounts, mergeLoadedPages, type LoadedPages } from "./board-paging";
import { computeDragEnd, moveAcrossColumns } from "./board-dnd";
import { KEY_DIRECTIONS, keyboardMove } from "./board-keyboard";
import { createSavingStore, SavingStoreContext } from "./saving-store";
import { SwimlaneBoard } from "./SwimlaneBoard";
import { useUIStore } from "@/stores/ui.store";
import { toast } from "sonner";
import { useRouter } from "next/navigation";

type TicketWithRelations = Ticket & {
  assignee: Pick<User, "id" | "displayName" | "avatarColor"> | null;
  extraAssignees?: { user: Pick<User, "id" | "displayName" | "avatarColor"> }[];
  labels: Pick<Label, "id" | "name" | "color">[];
  _count: { comments: number };
};

type ColumnWithTickets = Column & {
  tickets: TicketWithRelations[];
  /** All tickets in the column; Done columns arrive one page at a time (BE-13). */
  ticketCount?: number;
  /** Set while a Done column has more pages to load. */
  nextCursor?: string | null;
};

/** Lets the page patch cards in the board's local state (e.g. from the ticket panel). */
export interface BoardCanvasHandle {
  /** Adds `delta` to a card's comment count, clamped at zero. */
  adjustCommentCount: (ticketId: string, delta: number) => void;
}

interface BoardCanvasProps {
  board: Board;
  columns: ColumnWithTickets[];
  currentUserId: string;
  /** Admins and managers can rename columns and set what they count as. */
  canEditColumns?: boolean;
  /** Everyone who can appear on a card, for assignee rows (Group by). */
  people?: Pick<User, "id" | "displayName" | "avatarColor">[];
  ref?: React.Ref<BoardCanvasHandle>;
}

function withCommentDelta(t: TicketWithRelations, delta: number): TicketWithRelations {
  return { ...t, _count: { ...t._count, comments: Math.max(0, t._count.comments + delta) } };
}

export function BoardCanvas({ board, columns: initialColumns, currentUserId, canEditColumns = false, people = [], ref }: BoardCanvasProps) {
  const groupBy = useUIStore((s) => s.boardGroupBy);
  const router = useRouter();
  const [columns, setColumnsState] = useState(initialColumns);
  // Mirror of `columns` that drag handlers read synchronously. State updates are
  // applied on the next render, so handlers must never depend on values computed
  // inside a state updater (that is what made dropped cards silently not save).
  const columnsRef = useRef(initialColumns);
  const setColumns = useCallback((next: ColumnWithTickets[]) => {
    columnsRef.current = next;
    setColumnsState(next);
  }, []);
  const [activeTicket, setActiveTicket] = useState<TicketWithRelations | null>(null);
  // One store per board; cards subscribe to their own id (see saving-store.ts).
  const [savingStore] = useState(createSavingStore);

  // Done-column pages opened with "Show more", kept across board refreshes.
  const loadedPagesRef = useRef<Record<string, LoadedPages<TicketWithRelations>>>({});
  const [loadingColumns, setLoadingColumns] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    setColumns(mergeLoadedPages(initialColumns, loadedPagesRef.current));
  }, [initialColumns, setColumns]);

  // Only the changed card gets a new object, so only that (memoised) card re-renders.
  // The next server refresh replaces the board with the real counts.
  useImperativeHandle(
    ref,
    () => ({
      adjustCommentCount(ticketId, delta) {
        const cols = columnsRef.current;
        const col = cols.find((c) => c.tickets.some((t) => t.id === ticketId));
        if (col) {
          setColumns(
            cols.map((c) => (c === col ? { ...c, tickets: c.tickets.map((t) => (t.id === ticketId ? withCommentDelta(t, delta) : t)) } : c))
          );
        }
        // Done-column pages from "Show more" are re-applied after each refresh: keep them in step.
        for (const [columnId, pages] of Object.entries(loadedPagesRef.current)) {
          if (!pages.tickets.some((t) => t.id === ticketId)) continue;
          loadedPagesRef.current = {
            ...loadedPagesRef.current,
            [columnId]: { ...pages, tickets: pages.tickets.map((t) => (t.id === ticketId ? withCommentDelta(t, delta) : t)) },
          };
        }
      },
    }),
    [setColumns]
  );

  const loadMore = useCallback(
    async (columnId: string) => {
      const column = columnsRef.current.find((c) => c.id === columnId);
      if (!column?.nextCursor) return;
      setLoadingColumns((prev) => new Set(prev).add(columnId));
      try {
        const res = await loadMoreColumnTickets({ columnId, cursor: column.nextCursor });
        if (!res.success) {
          toast.error(res.error || "Couldn't load more cards. Try again.");
          return;
        }
        const page = { tickets: res.data.tickets as TicketWithRelations[], nextCursor: res.data.nextCursor };
        const prev = loadedPagesRef.current[columnId];
        loadedPagesRef.current = {
          ...loadedPagesRef.current,
          [columnId]: { tickets: [...(prev?.tickets ?? []), ...page.tickets], nextCursor: page.nextCursor },
        };
        setColumns(appendPage(columnsRef.current, columnId, page));
      } catch {
        toast.error("Network error: couldn't load more cards.");
      } finally {
        setLoadingColumns((prev) => {
          const n = new Set(prev);
          n.delete(columnId);
          return n;
        });
      }
    },
    [setColumns]
  );

  // Keyboard drags decide their target themselves (board-keyboard.ts) instead of
  // leaving it to geometry: while set, collision detection reports this id.
  const keyboardOverRef = useRef<string | null>(null);

  const collisionDetection: CollisionDetection = useCallback((args) => {
    const forced = keyboardOverRef.current;
    if (forced && args.droppableContainers.some((c) => c.id === forced)) return [{ id: forced }];
    return rectIntersection(args);
  }, []);

  /**
   * Arrow keys while a card is picked up: Up/Down step within its column,
   * Left/Right move it to the adjacent column at the same position (or the end).
   * Returns where the drag overlay should go; `over` comes from keyboardOverRef.
   */
  const keyboardCoordinates: KeyboardCoordinateGetter = useCallback(
    (event, { context }) => {
      const direction = KEY_DIRECTIONS[event.code];
      if (!direction) return undefined;
      event.preventDefault();
      const { active, over, collisionRect, droppableRects, droppableContainers } = context;
      if (!active || !collisionRect) return undefined;
      const activeId = String(active.id);

      // Only rendered cards count: filters hide the rest, and they aren't droppable.
      const ordered = [...columnsRef.current].sort((a, b) => a.order - b.order);
      const model = ordered.map((c) => ({
        id: c.id,
        ticketIds: c.tickets.filter((t) => droppableContainers.get(t.id)).map((t) => t.id),
      }));
      const move = keyboardMove(model, activeId, over ? String(over.id) : null, direction);
      if (!move) return undefined;

      if (move.kind === "within") {
        const rect = droppableRects.get(move.overId);
        keyboardOverRef.current = move.overId;
        if (!rect) return { x: collisionRect.left, y: collisionRect.top };
        const fromIndex = model.find((c) => c.id === move.columnId)!.ticketIds.indexOf(activeId);
        // Cards between shift to make room, so below the start align bottoms, above align tops.
        return { x: rect.left, y: move.index > fromIndex ? rect.bottom - collisionRect.height : rect.top };
      }

      // Across: rects are read before the move, so the card goes where `beforeId` is now.
      const target = model.find((c) => c.id === move.columnId)!;
      const before = move.beforeId ? droppableRects.get(move.beforeId) : null;
      const lastId = target.ticketIds[target.ticketIds.length - 1];
      const last = lastId ? droppableRects.get(lastId) : null;
      const lane = droppableRects.get(move.columnId);
      const coords = before
        ? { x: before.left, y: before.top }
        : last
          ? { x: last.left, y: last.bottom + 6 }
          : lane
            ? { x: lane.left + 6, y: lane.top + 6 }
            : { x: collisionRect.left, y: collisionRect.top };

      const next = moveAcrossColumns(columnsRef.current, activeId, move.beforeId ?? move.columnId);
      if (next) setColumns(carryCounts(columnsRef.current, next));
      // Over its new column: dropping now keeps the card exactly where it was put.
      keyboardOverRef.current = move.columnId;
      return coords;
    },
    [setColumns]
  );

  const sensors = useSensors(
    // Mouse: start after 3px so a click still opens the card.
    useSensor(MouseSensor, { activationConstraint: { distance: 3 } }),
    // Touch: press-and-hold, so a swipe scrolls the board instead of grabbing a card.
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    // Keyboard: Space picks up / drops, arrows move, Escape cancels. Enter stays "open".
    useSensor(KeyboardSensor, {
      coordinateGetter: keyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    })
  );

  // Screen-reader narration in words people use (titles and column names, not ids).
  const accessibility = useMemo(() => {
    const ticketTitle = (id: UniqueIdentifier) => {
      for (const col of columnsRef.current) {
        const t = col.tickets.find((x) => x.id === id);
        if (t) return t.title;
      }
      return "Card";
    };
    /** Where the card would land if dropped now (the same rule handleDragEnd saves). */
    const landing = (activeId: UniqueIdentifier, overId: UniqueIdentifier) => {
      const result = computeDragEnd(columnsRef.current, String(activeId), String(overId));
      const col = result && result.columns.find((c) => c.id === result.toColumnId);
      if (!result || !col) return "";
      return `${col.name}, position ${result.toOrder + 1} of ${col.ticketCount ?? col.tickets.length}`;
    };
    const announcements: Announcements = {
      onDragStart: ({ active }) => `Picked up ${ticketTitle(active.id)}. ${landing(active.id, active.id)}.`,
      onDragOver: ({ active, over }) =>
        over ? `${ticketTitle(active.id)} is over ${landing(active.id, over.id)}.` : `${ticketTitle(active.id)} is no longer over a column.`,
      onDragEnd: ({ active, over }) =>
        over ? `Dropped ${ticketTitle(active.id)} in ${landing(active.id, active.id)}.` : `Dropped ${ticketTitle(active.id)}. It was not moved.`,
      onDragCancel: ({ active }) => `Moving ${ticketTitle(active.id)} was cancelled. It is back where it started.`,
    };
    return {
      announcements,
      screenReaderInstructions: {
        draggable:
          "To move this card, press Space. Use the arrow keys to move it between positions and columns, Space or Enter to drop it, and Escape to cancel. Press Enter to open it.",
      },
    };
  }, []);

  // Columns as they were when the drag started, restored if the drag is cancelled
  // or dropped outside every column (cross-column hovering already moved the card).
  const dragStartColumnsRef = useRef<ColumnWithTickets[] | null>(null);

  const handleDragStart = useCallback((event: DragStartEvent) => {
    keyboardOverRef.current = null;
    dragStartColumnsRef.current = columnsRef.current;
    const id = String(event.active.id);
    for (const col of columnsRef.current) {
      const ticket = col.tickets.find((t) => t.id === id);
      if (ticket) {
        setActiveTicket(ticket);
        return;
      }
    }
  }, []);

  const handleDragOver = useCallback(
    (event: DragOverEvent) => {
      const next = moveAcrossColumns(columnsRef.current, String(event.active.id), event.over ? String(event.over.id) : null);
      if (next) setColumns(carryCounts(columnsRef.current, next));
    },
    [setColumns]
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      keyboardOverRef.current = null;
      setActiveTicket(null);
      const startColumns = dragStartColumnsRef.current;
      dragStartColumnsRef.current = null;
      const ticketId = String(event.active.id);
      const result = computeDragEnd(columnsRef.current, ticketId, event.over ? String(event.over.id) : null);
      if (!result) {
        if (startColumns) setColumns(startColumns);
        return;
      }
      if (result.columns !== columnsRef.current) setColumns(carryCounts(columnsRef.current, result.columns));

      // Persist in the background so the UI stays immediately responsive.
      savingStore.add(ticketId);
      moveTicket({ ticketId, toColumnId: result.toColumnId, toOrder: result.toOrder })
        .then((res) => {
          if (!res.success) {
            toast.error(res.error || "Couldn't move that card — reloaded the board");
            // Re-sync from the server so the board never diverges from reality
            router.refresh();
          }
        })
        .catch(() => {
          toast.error("Network error — couldn't move that card");
          router.refresh();
        })
        .finally(() => savingStore.remove(ticketId));
    },
    [router, setColumns, savingStore]
  );

  const handleDragCancel = useCallback(() => {
    keyboardOverRef.current = null;
    setActiveTicket(null);
    if (dragStartColumnsRef.current) setColumns(dragStartColumnsRef.current);
    dragStartColumnsRef.current = null;
  }, [setColumns]);

  const sortedColumns = useMemo(() => [...columns].sort((a, b) => a.order - b.order), [columns]);

  if (groupBy !== "none") {
    return (
      <SavingStoreContext.Provider value={savingStore}>
        <SwimlaneBoard
          board={board}
          columns={sortedColumns}
          setColumns={setColumns}
          columnsRef={columnsRef}
          groupBy={groupBy}
          currentUserId={currentUserId}
          people={people}
          savingStore={savingStore}
        />
      </SavingStoreContext.Provider>
    );
  }

  return (
    <SavingStoreContext.Provider value={savingStore}>
    <DndContext
      // Stable id: dnd-kit's own counter differs between server and client, which broke
      // hydration and left cards' aria-describedby pointing at a missing node (QA).
      id={`board-dnd-${board.id}`}
      sensors={sensors}
      collisionDetection={collisionDetection}
      accessibility={accessibility}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className="board-canvas h-full px-4 sm:px-6 pt-3 pb-4">
        {sortedColumns.map((column) => (
            <ColumnContainer
              key={column.id}
              column={column}
              board={board}
              currentUserId={currentUserId}
              canEditColumns={canEditColumns}
              onLoadMore={loadMore}
              loadingMore={loadingColumns.has(column.id)}
            />
          ))}
      </div>

      <DragOverlay>
        {activeTicket ? (
          <div className="rotate-[2.5deg] shadow-2xl rounded-[10px]">
            <TicketCard ticket={activeTicket} boardKey={board.key} isDragging />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
    </SavingStoreContext.Provider>
  );
}
