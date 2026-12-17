"use client";

/**
 * A board's issues on a month grid by due date. Drag an issue to another day to change its due
 * date; click it to open it. Days are the viewer's own, as on the cards and in the issue panel.
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { ChevronLeft, ChevronRight, CalendarOff } from "lucide-react";
import { toast } from "sonner";
import type { Column, Label } from "@prisma/client";
import { updateTicket } from "@/server/actions/ticket.actions";
import { IssuePanelHost, type PanelUser } from "./IssuePanelHost";
import { TypeIcon, stageOf } from "@/components/shared/StatusGlyphs";
import { useClock } from "@/components/shared/clock";
import { useUIStore } from "@/stores/ui.store";
import { issueKey } from "@/lib/board/keys";
import { dueOn, monthGrid, monthKey, parseMonth, shiftMonth, ymdIn } from "@/lib/board/calendar";
import { buttonStyles } from "@/components/ui/styles";
import { cn } from "@/lib/utils";

type CalTicket = {
  id: string;
  number: number;
  title: string;
  type: "EPIC" | "STORY" | "TASK" | "BUG" | "SUBTASK";
  priority: string;
  dueDate: string;
  columnId: string;
  assignee: { id: string; displayName: string; avatarColor: string } | null;
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHOWN = 3;

function Chip({ t, boardKey, done, onOpen }: { t: CalTicket; boardKey: string; done: boolean; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: t.id });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...attributes}
      {...listeners}
      onClick={onOpen}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      className={cn(
        "w-full flex items-center gap-1.5 h-6 px-1.5 rounded-md text-left text-xs bg-surface-elevated shadow-raised hover:shadow-raised-hover transition-shadow focus-visible:outline-none focus-visible:shadow-focus touch-none",
        isDragging && "relative z-20 shadow-xl cursor-grabbing",
        done && "opacity-60"
      )}
      title={`${issueKey(boardKey, t.number)} ${t.title}`}
      aria-label={`${issueKey(boardKey, t.number)}: ${t.title}. Press Enter to open, Space to move to another day.`}
    >
      <TypeIcon type={t.type} size={12} />
      <span className={cn("truncate text-foreground", done && "line-through")}>{t.title}</span>
    </button>
  );
}

function Day({
  ymd,
  day,
  inMonth,
  isToday,
  children,
}: {
  ymd: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: ymd });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "min-h-[112px] p-1.5 flex flex-col gap-1 border-b border-r border-surface-border transition-colors",
        !inMonth && "bg-surface-base/60",
        isOver && "bg-primary/[0.07]"
      )}
    >
      <span
        className={cn(
          "self-start text-xs tabular-nums w-6 h-6 flex items-center justify-center rounded-full",
          isToday ? "bg-primary text-primary-foreground font-semibold" : inMonth ? "text-foreground" : "text-tertiary"
        )}
      >
        {day}
      </span>
      {children}
    </div>
  );
}

export function BoardCalendar({
  board,
  month,
  columns,
  tickets: initial,
  unscheduled,
  users,
  labels,
  boardMemberIds,
  currentUserId,
  currentUserRole,
}: {
  board: { id: string; key: string };
  month: string;
  columns: Pick<Column, "id" | "name" | "order" | "category">[];
  tickets: CalTicket[];
  unscheduled: number;
  users: PanelUser[];
  labels: Pick<Label, "id" | "name" | "color">[];
  boardMemberIds: string[];
  currentUserId: string;
  currentUserRole: "ADMIN" | "MANAGER" | "MEMBER";
}) {
  const router = useRouter();
  const clock = useClock();
  const setOpenTicketId = useUIStore((s) => s.setOpenTicketId);
  const [tickets, setTickets] = useState(initial);
  const [expanded, setExpanded] = useState<string | null>(null);
  useEffect(() => setTickets(initial), [initial]);

  const { year, month: m } = parseMonth(month)!;
  const grid = useMemo(() => monthGrid(year, m), [year, m]);
  const zone = clock?.timeZone;
  const today = clock ? ymdIn(new Date(clock.now), zone) : "";
  const doneColumns = useMemo(() => new Set(columns.filter((c) => stageOf(c) === "done").map((c) => c.id)), [columns]);
  const byDay = useMemo(() => {
    const map = new Map<string, CalTicket[]>();
    for (const t of tickets) {
      const k = ymdIn(new Date(t.dueDate), zone);
      map.set(k, [...(map.get(k) ?? []), t]);
    }
    return map;
  }, [tickets, zone]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor)
  );

  const onDragEnd = async (e: DragEndEvent) => {
    if (!e.over) return;
    const ticket = tickets.find((t) => t.id === e.active.id);
    const ymd = String(e.over.id);
    if (!ticket || ymdIn(new Date(ticket.dueDate), zone) === ymd) return;
    const before = tickets;
    const due = dueOn(ymd);
    setTickets((all) => all.map((t) => (t.id === ticket.id ? { ...t, dueDate: due } : t)));
    const res = await updateTicket({ ticketId: ticket.id, changes: { dueDate: due } }).catch(() => null);
    if (!res?.success) {
      setTickets(before);
      toast.error(res && !res.success ? res.error : "Couldn't change the due date. Try again.");
      return;
    }
    toast.success(`${issueKey(board.key, ticket.number)} is now due ${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(due))}`);
  };

  const prev = shiftMonth(year, m, -1);
  const next = shiftMonth(year, m, 1);
  const title = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, m - 1, 1)));
  const href = (y: number, mo: number) => `/board/${board.id}/calendar?month=${monthKey(y, mo)}`;
  const thisMonth = today ? today.slice(0, 7) : "";

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="px-4 sm:px-6 py-4 animate-fade-in">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <h2 className="text-lg font-semibold text-foreground mr-2">{title}</h2>
          <Link href={href(prev.year, prev.month)} className={buttonStyles("ghost", "sm", "w-8 px-0")} aria-label="Previous month">
            <ChevronLeft size={16} />
          </Link>
          <Link href={href(next.year, next.month)} className={buttonStyles("ghost", "sm", "w-8 px-0")} aria-label="Next month">
            <ChevronRight size={16} />
          </Link>
          {thisMonth && thisMonth !== month && (
            <Link href={`/board/${board.id}/calendar`} className={buttonStyles("secondary", "sm")}>
              Today
            </Link>
          )}
          <span className="ml-auto flex items-center gap-1.5 text-sm text-muted-foreground">
            <CalendarOff size={14} />
            {unscheduled} open issue{unscheduled === 1 ? "" : "s"} without a due date
          </span>
        </div>

        <DndContext id={`cal-${board.id}`} sensors={sensors} onDragEnd={onDragEnd}>
          <div className="rounded-xl overflow-hidden border-l border-t border-surface-border">
            <div className="grid grid-cols-7">
              {WEEKDAYS.map((d) => (
                <div key={d} className="px-2 py-2 text-2xs font-semibold uppercase tracking-[0.05em] text-muted-foreground border-b border-r border-surface-border bg-surface-base">
                  {d}
                </div>
              ))}
              {grid.map((d) => {
                const list = byDay.get(d.ymd) ?? [];
                const open = expanded === d.ymd;
                const shown = open ? list : list.slice(0, SHOWN);
                return (
                  <Day key={d.ymd} ymd={d.ymd} day={d.day} inMonth={d.inMonth} isToday={d.ymd === today}>
                    {shown.map((t) => (
                      <Chip key={t.id} t={t} boardKey={board.key} done={doneColumns.has(t.columnId)} onOpen={() => setOpenTicketId(t.id)} />
                    ))}
                    {!open && list.length > SHOWN && (
                      <button type="button" onClick={() => setExpanded(d.ymd)} className="px-1.5 text-left text-2xs font-medium text-muted-foreground hover:text-foreground">
                        +{list.length - SHOWN} more
                      </button>
                    )}
                  </Day>
                );
              })}
            </div>
          </div>
        </DndContext>
        <p className="mt-3 text-xs text-muted-foreground">Drag an issue to another day to change its due date.</p>
      </div>

      <IssuePanelHost
        scopeKey={`cal-${board.id}`}
        allUsers={users}
        allLabels={labels}
        allColumns={columns}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        boardMemberIds={boardMemberIds}
        onClose={() => {
          useUIStore.getState().closeTicketPanel();
          router.refresh();
        }}
      />
    </div>
  );
}
