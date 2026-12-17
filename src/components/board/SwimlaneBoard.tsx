"use client";

/**
 * The board grouped into rows ("Group by" assignee or epic, as in Jira). Each row is split into
 * the board's columns; dragging a card to another column moves it, and to another row reassigns
 * it (assignee rows) or files it under that epic (epic rows).
 */
import { useCallback, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { Board, Column, Label, Ticket, User } from "@prisma/client";
import { ChevronDown, UserRound } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { TicketCard } from "./TicketCard";
import { StageIcon, stageOf, TypeIcon } from "@/components/shared/StatusGlyphs";
import { Avatar } from "@/components/shared";
import { assignTicket, moveTicket, setTicketParent } from "@/server/actions/ticket.actions";
import { carryCounts } from "./board-paging";
import { matchesBoardFilters } from "./board-dnd";
import { useBoardFilters } from "./use-board-filters";
import { buildLanes, cellId, dropTarget, laneChangeProblem, laneKeyOf, NO_EPIC, UNASSIGNED, type GroupBy } from "./swimlanes";
import type { SavingStore } from "./saving-store";
import { cn } from "@/lib/utils";

type Person = Pick<User, "id" | "displayName" | "avatarColor">;
type CardTicket = Ticket & {
  assignee: Person | null;
  extraAssignees?: { user: Person }[];
  labels: Pick<Label, "id" | "name" | "color">[];
  _count: { comments: number };
  parent?: Pick<Ticket, "id" | "number" | "title" | "type"> | null;
};
type LaneColumn = Column & { tickets: CardTicket[]; ticketCount?: number; nextCursor?: string | null };

function Cell({ id, children, empty }: { id: string; children: React.ReactNode; empty: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "rounded-lg p-1.5 flex flex-col gap-1.5 min-h-[56px] transition-[background-color,box-shadow] duration-150",
        isOver && "bg-primary/[0.07] shadow-[inset_0_0_0_1.5px_hsl(var(--primary)/0.35)]"
      )}
    >
      {children}
      {empty && !isOver && <span className="sr-only">No issues</span>}
    </div>
  );
}

export function SwimlaneBoard({
  board,
  columns,
  setColumns,
  columnsRef,
  groupBy,
  currentUserId,
  people,
  savingStore,
}: {
  savingStore: SavingStore;
  board: Board;
  columns: LaneColumn[];
  setColumns: (next: LaneColumn[]) => void;
  columnsRef: React.MutableRefObject<LaneColumn[]>;
  groupBy: GroupBy;
  currentUserId: string;
  people: Person[];
}) {
  const router = useRouter();
  const filters = useBoardFilters(currentUserId);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [active, setActive] = useState<CardTicket | null>(null);
  const startRef = useRef<LaneColumn[] | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 3 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] } })
  );

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  // Epics: the board's epic cards, plus any epic a card points at (a Scrum board shows only the sprint).
  const epics = useMemo(() => {
    const m = new Map<string, Pick<Ticket, "id" | "number" | "title" | "type">>();
    for (const c of columns)
      for (const t of c.tickets) {
        if (t.type === "EPIC") m.set(t.id, { id: t.id, number: t.number, title: t.title, type: t.type });
        else if (t.parent?.type === "EPIC" && !m.has(t.parent.id)) m.set(t.parent.id, t.parent);
      }
    return m;
  }, [columns]);

  const visible = useMemo(
    () => columns.map((c) => ({ ...c, tickets: c.tickets.filter((t) => matchesBoardFilters(t, filters)) })),
    [columns, filters]
  );
  const lanes = useMemo(
    () =>
      buildLanes(visible.flatMap((c) => c.tickets), groupBy, {
        people: new Map(people.map((p) => [p.id, p.displayName])),
        epics: new Map([...epics.values()].map((e) => [e.id, e.title])),
        currentUserId,
      }),
    [visible, groupBy, people, epics, currentUserId]
  );

  const onDragStart = useCallback(
    (e: DragStartEvent) => {
      startRef.current = columnsRef.current;
      const id = String(e.active.id);
      setActive(columnsRef.current.flatMap((c) => c.tickets).find((t) => t.id === id) ?? null);
    },
    [columnsRef]
  );

  const onDragEnd = useCallback(
    (e: DragEndEvent) => {
      setActive(null);
      const cols = columnsRef.current;
      const res = dropTarget(cols, String(e.active.id), e.over ? String(e.over.id) : null, groupBy);
      if (!res) return;
      const ticket = cols.flatMap((c) => c.tickets).find((t) => t.id === res.ticketId)!;
      const laneChanged = res.fromLane !== res.toLane;
      if (laneChanged) {
        const problem = laneChangeProblem(ticket, groupBy);
        if (problem) {
          toast.error(problem);
          return;
        }
      }
      const moved = ticket.columnId !== res.toColumnId || cols.find((c) => c.id === res.toColumnId)!.tickets.sort((a, b) => a.order - b.order).findIndex((t) => t.id === ticket.id) !== res.toOrder;

      // Show it at once; the server catches up behind.
      let patched: CardTicket = { ...ticket, columnId: res.toColumnId };
      if (laneChanged && groupBy === "assignee") {
        const person = res.toLane === UNASSIGNED ? null : (peopleById.get(res.toLane) ?? null);
        patched = { ...patched, assigneeId: person?.id ?? null, assignee: person };
      }
      if (laneChanged && groupBy === "epic") {
        const epic = res.toLane === NO_EPIC ? null : (epics.get(res.toLane) ?? null);
        patched = { ...patched, parentId: epic?.id ?? null, parent: epic };
      }
      const next = cols.map((c) => {
        let tickets = c.tickets.filter((t) => t.id !== ticket.id).sort((a, b) => a.order - b.order);
        if (c.id === res.toColumnId) tickets = [...tickets.slice(0, res.toOrder), patched, ...tickets.slice(res.toOrder)];
        if (c.id !== res.toColumnId && c.id !== ticket.columnId) return c;
        return { ...c, tickets: tickets.map((t, i) => ({ ...t, order: i })) };
      });
      setColumns(carryCounts(cols, next));

      savingStore.add(ticket.id);
      (async () => {
        const results = [];
        if (moved) results.push(await moveTicket({ ticketId: ticket.id, toColumnId: res.toColumnId, toOrder: res.toOrder }));
        if (laneChanged && groupBy === "assignee") results.push(await assignTicket({ ticketId: ticket.id, assigneeId: res.toLane === UNASSIGNED ? null : res.toLane }));
        if (laneChanged && groupBy === "epic") results.push(await setTicketParent({ ticketId: ticket.id, parentId: res.toLane === NO_EPIC ? null : res.toLane }));
        const failed = results.find((r) => !r.success);
        if (failed && !failed.success) {
          toast.error(failed.error || "Couldn't save that move. The board was reloaded.");
          router.refresh();
        }
      })()
        .catch(() => {
          toast.error("Network error: couldn't save that move.");
          router.refresh();
        })
        .finally(() => savingStore.remove(ticket.id));
    },
    [columnsRef, groupBy, peopleById, epics, setColumns, savingStore, router]
  );

  const gridStyle = { gridTemplateColumns: `repeat(${columns.length}, minmax(260px, 292px))` };

  return (
    <DndContext id={`lanes-${board.id}`} sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActive(null)}>
      <div className="h-full overflow-auto px-4 sm:px-6 pb-6">
        <div className="relative w-max min-w-full pt-3">
          {/* Each column is one continuous lane behind every row, as in Jira */}
          <div aria-hidden="true" className="absolute inset-x-0 top-3 bottom-0 grid gap-2 pointer-events-none" style={gridStyle}>
            {columns.map((c) => (
              <div key={c.id} className="rounded-xl bg-surface-base" />
            ))}
          </div>
          {/* Column names once, at the top */}
          <div className="sticky top-0 z-10 grid gap-2 bg-background" style={gridStyle}>
            {columns.map((c) => (
              <div key={c.id} className="flex items-center gap-2 px-3 h-10 rounded-t-xl bg-surface-base">
                <StageIcon stage={stageOf(c)} />
                <span className="text-xs font-semibold uppercase tracking-[0.04em] text-muted-foreground truncate">{c.name}</span>
                <span className="text-2xs text-muted-foreground tabular-nums ml-auto">{visible.find((v) => v.id === c.id)!.tickets.length}</span>
              </div>
            ))}
          </div>

          {lanes.length === 0 && <p className="py-16 text-center text-sm text-muted-foreground">No issues match these filters.</p>}

          {lanes.map((lane) => {
            const isCollapsed = collapsed.has(lane.key);
            const person = groupBy === "assignee" ? peopleById.get(lane.key) : undefined;
            return (
              <section key={lane.key} className="relative pb-1 [&+section]:border-t [&+section]:border-foreground/[0.07]" aria-label={lane.label}>
                <button
                  type="button"
                  onClick={() =>
                    setCollapsed((prev) => {
                      const n = new Set(prev);
                      if (n.has(lane.key)) n.delete(lane.key);
                      else n.add(lane.key);
                      return n;
                    })
                  }
                  aria-expanded={!isCollapsed}
                  className="sticky left-0 mx-1 mt-1 flex items-center gap-2 h-9 pr-3 pl-1.5 rounded-lg text-sm hover:bg-foreground/[0.05] transition-colors focus-visible:outline-none focus-visible:shadow-focus"
                >
                  <ChevronDown size={15} className={cn("text-muted-foreground transition-transform duration-150", isCollapsed && "-rotate-90")} />
                  {groupBy === "assignee" ? (
                    person ? (
                      <Avatar displayName={person.displayName} avatarColor={person.avatarColor} size="sm" />
                    ) : (
                      <span className="w-6 h-6 rounded-full border border-dashed border-foreground/25 text-tertiary flex items-center justify-center">
                        <UserRound size={12} />
                      </span>
                    )
                  ) : lane.key !== NO_EPIC ? (
                    <TypeIcon type="EPIC" size={15} />
                  ) : null}
                  <span className="font-medium text-foreground">{lane.label}</span>
                  {lane.key === currentUserId && groupBy === "assignee" && <span className="text-2xs text-muted-foreground">(you)</span>}
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {lane.tickets} issue{lane.tickets === 1 ? "" : "s"}
                  </span>
                </button>
                {!isCollapsed && (
                  <div className="grid gap-2" style={gridStyle}>
                    {visible.map((c) => {
                      const cards = c.tickets.filter((t) => laneKeyOf(t, groupBy) === lane.key).sort((a, b) => a.order - b.order);
                      return (
                        <Cell key={c.id} id={cellId(lane.key, c.id)} empty={cards.length === 0}>
                          <SortableContext items={cards.map((t) => t.id)} strategy={verticalListSortingStrategy}>
                            {cards.map((t) => (
                              <TicketCard key={t.id} ticket={t} boardKey={board.key} />
                            ))}
                          </SortableContext>
                        </Cell>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
          {columns.some((c) => c.nextCursor) && (
            <p className="mt-4 text-xs text-muted-foreground">Older finished issues aren&apos;t shown in rows. Turn Group by off to load them.</p>
          )}
        </div>
      </div>
      <DragOverlay>
        {active ? (
          <div className="rotate-[1.5deg] shadow-xl rounded-lg w-[280px]">
            <TicketCard ticket={active} boardKey={board.key} isDragging />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
