"use client";

import { Mark } from "@/components/sketch";
import { useState, useEffect } from "react";
import { ChevronLeft, ChevronRight, Plus, Search, Check } from "lucide-react";
import { Dialog, Input, SectionLabel, buttonStyles } from "@/components/ui";
import { seriesColor } from "@/components/ui/chart-colors";
import Link from "next/link";

interface Board {
  id: string;
  name: string;
}

interface Ticket {
  id: string;
  title: string;
  boardId: string;
  dueDate: Date | null;
  /** From the server: the ticket's board, or My Tasks when that board is closed to you. */
  href?: string;
}

interface CalendarClientProps {
  boards: Board[];
  tickets: Ticket[];
  month: number;
  year: number;
  monthName: string;
  shortMonthName: string;
  firstDayOfMonth: number;
  daysInMonth: number;
  todayDate: number;
  todayMonth: number;
  todayYear: number;
}

/** Most chips shown in a day cell before the "+N more" button. */
const MAX_CHIPS = 3;

export default function CalendarClient({
  boards,
  tickets,
  month,
  year,
  monthName,
  shortMonthName,
  firstDayOfMonth,
  daysInMonth,
  todayDate,
  todayMonth,
  todayYear
}: CalendarClientProps) {
  
  // Initialize all boards as checked
  const [checkedBoards, setCheckedBoards] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    boards.forEach(b => initial[b.id] = true);
    return initial;
  });
  const [searchQuery, setSearchQuery] = useState("");
  // Day whose full list is open ("+N more").
  const [openDay, setOpenDay] = useState<number | null>(null);

  // Keep the filter in sync if the board list changes (new board → visible)
  useEffect(() => {
    setCheckedBoards((prev) => {
      const next = { ...prev };
      let changed = false;
      boards.forEach((b) => {
        if (!(b.id in next)) {
          next[b.id] = true;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [boards]);

  const toggleBoard = (boardId: string) => {
    setCheckedBoards(prev => ({ ...prev, [boardId]: !prev[boardId] }));
  };

  const currentMonthDate = new Date(year, month - 1, 1);
  const nextMonthDate = new Date(year, month, 1);
  const prevMonthDate = new Date(year, month - 2, 1);
  
  const daysOfWeek = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  
  // Each board keeps one colour (its position in the board list); past 8 boards they share
  // the neutral "Other" colour and are told apart by name (tooltip and the board list).
  const boardColor: Record<string, string> = {};
  const boardName: Record<string, string> = {};
  boards.forEach((board, index) => {
    boardColor[board.id] = seriesColor(index);
    boardName[board.id] = board.name;
  });
  
  // Map tickets to calendar events, filtering out unchecked boards + search
  const q = searchQuery.trim().toLowerCase();
  const calendarEvents = tickets
    .filter(t => t.dueDate && checkedBoards[t.boardId])
    .filter(t => q === "" || t.title.toLowerCase().includes(q))
    .map(ticket => {
      const date = new Date(ticket.dueDate!);
      return {
        id: ticket.id,
        title: ticket.title,
        date: date.getDate(),
        color: boardColor[ticket.boardId] ?? seriesColor(-1),
        boardId: ticket.boardId,
        href: ticket.href ?? `/board/${ticket.boardId}?ticket=${ticket.id}`,
      }
    });

  // Grid needs 5 or 6 rows depending on the month (e.g. 31-day month starting Sat)
  const totalCells = Math.ceil((firstDayOfMonth + daysInMonth) / 7) * 7;
  const gridRows = totalCells / 7;

  const prevHref = `/calendar?month=${prevMonthDate.getMonth() + 1}&year=${prevMonthDate.getFullYear()}`;
  const nextHref = `/calendar?month=${nextMonthDate.getMonth() + 1}&year=${nextMonthDate.getFullYear()}`;
  const isThisMonth = month === todayMonth && year === todayYear;
  const eventsThisMonth = calendarEvents.length;

  return (
    <div className="flex flex-col lg:flex-row h-full w-full overflow-hidden animate-fade-in">
      {/* Left rail: mini month + board filters */}
      <aside className="hidden lg:flex flex-col w-[264px] shrink-0 border-r border-surface-border bg-surface-base/50 p-5 overflow-y-auto custom-scrollbar gap-7">
        {boards.length > 0 && (
          <Link href={`/board/${boards[0].id}`} className={buttonStyles("primary", "md", "w-full")}>
            <Plus size={15} /> New task
          </Link>
        )}

        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-foreground">
              {monthName} {year}
            </h3>
            <div className="flex gap-0.5">
              <Link href={prevHref} aria-label="Previous month" className="h-7 w-7 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors">
                <ChevronLeft size={15} />
              </Link>
              <Link href={nextHref} aria-label="Next month" className="h-7 w-7 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors">
                <ChevronRight size={15} />
              </Link>
            </div>
          </div>
          <div className="grid grid-cols-7 text-center text-2xs mb-1">
            {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
              <div key={i} className="text-tertiary font-semibold py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-0.5 text-center text-xs">
            {Array.from({ length: totalCells }).map((_, i) => {
              const date = i - firstDayOfMonth + 1;
              const inMonth = date > 0 && date <= daysInMonth;
              const isToday = date === todayDate && isThisMonth;
              const hasEvents = inMonth && calendarEvents.some((e) => e.date === date);
              return (
                <div
                  key={i}
                  className={`relative mx-auto w-8 h-8 flex items-center justify-center rounded-full ${
                    isToday ? "bg-primary text-primary-foreground font-semibold" : inMonth ? "text-foreground" : "text-tertiary"
                  }`}
                >
                  {inMonth ? date : date <= 0 ? new Date(year, month - 1, 0).getDate() + date : date - daysInMonth}
                  {hasEvents && !isToday && <span className="absolute bottom-1 w-1 h-1 rounded-full bg-primary" />}
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <SectionLabel className="mb-3">Boards</SectionLabel>
          {boards.length === 0 ? (
            <p className="text-sm text-muted-foreground">No boards yet.</p>
          ) : (
            <div className="space-y-1">
              {boards.map((board, idx) => {
                const isChecked = checkedBoards[board.id];
                const hex = seriesColor(idx);
                return (
                  <button
                    key={board.id}
                    onClick={() => toggleBoard(board.id)}
                    aria-pressed={isChecked}
                    className="w-full flex items-center gap-3 h-8 px-2 rounded-lg text-left hover:bg-surface-hover transition-colors"
                  >
                    <span
                      className="w-4 h-4 rounded-[5px] border flex items-center justify-center transition-colors"
                      style={isChecked ? { backgroundColor: hex, borderColor: hex } : { borderColor: "hsl(var(--border))" }}
                      aria-hidden="true"
                    >
                      {isChecked && <Check size={11} strokeWidth={3.5} className="text-white drop-shadow-[0_0_1px_rgba(0,0,0,0.6)]" />}
                    </span>
                    <span className={`text-sm truncate ${isChecked ? "text-foreground font-medium" : "text-muted-foreground"}`}>{board.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="flex flex-wrap items-center gap-3 px-4 md:px-6 py-3 border-b border-surface-border shrink-0">
          <div className="flex items-center gap-2">
            <h2 className="page-title">
              <span className="hidden sm:inline">{monthName} {year}</span>
              <span className="sm:hidden">{shortMonthName} {year}</span>
            </h2>
            <span className="text-sm text-muted-foreground tabular-nums">· {eventsThisMonth} due</span>
          </div>
          <div className="flex items-center gap-0.5 rounded-lg border border-surface-border bg-surface-elevated p-0.5">
            <Link href="/calendar" className={`h-8 px-3 flex items-center text-sm font-semibold rounded-md transition-colors ${isThisMonth ? "text-muted-foreground" : "text-foreground hover:bg-surface-base"}`}>
              Today
            </Link>
            <span className="w-px h-4 bg-surface-border" />
            <Link href={prevHref} aria-label="Previous month" className="h-8 w-8 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-md hover:bg-surface-hover transition-colors">
              <ChevronLeft size={16} />
            </Link>
            <Link href={nextHref} aria-label="Next month" className="h-8 w-8 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-md hover:bg-surface-hover transition-colors">
              <ChevronRight size={16} />
            </Link>
          </div>
          <div className="relative w-full md:w-64 md:ml-auto">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
            <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search tasks…" aria-label="Search tasks" className="pl-9" />
          </div>
        </header>

        {/* Phones and tablets: the board list doubles as the colour key and the filter. */}
        {boards.length > 0 && (
          <div className="lg:hidden flex gap-1.5 overflow-x-auto no-scrollbar px-4 md:px-6 py-2 border-b border-surface-border" role="group" aria-label="Boards shown">
            {boards.map((board, idx) => {
              const on = checkedBoards[board.id];
              return (
                <button
                  key={board.id}
                  type="button"
                  onClick={() => toggleBoard(board.id)}
                  aria-pressed={on}
                  className={`shrink-0 inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full border text-xs transition-colors ${
                    on ? "border-foreground/20 text-foreground bg-surface-elevated" : "border-surface-border text-muted-foreground"
                  }`}
                >
                  <span className="w-2 h-2 rounded-full" style={{ background: on ? seriesColor(idx) : "transparent", boxShadow: `inset 0 0 0 1.5px ${seriesColor(idx)}` }} aria-hidden="true" />
                  {board.name}
                </button>
              );
            })}
          </div>
        )}

        <div className="flex-1 flex flex-col p-3 md:p-5 overflow-hidden">
          <div
            className="grid grid-cols-7 gap-px bg-surface-border border border-surface-border rounded-xl overflow-hidden flex-1 shadow-card"
            style={{ gridTemplateRows: `auto repeat(${gridRows}, minmax(0, 1fr))` }}
          >
            {daysOfWeek.map((day) => (
              <div key={day} className="bg-surface-elevated py-2 text-center text-xs font-medium text-muted-foreground">
                <span className="hidden md:inline">{day}</span>
                <span className="md:hidden">{day.charAt(0)}</span>
              </div>
            ))}

            {Array.from({ length: totalCells }).map((_, i) => {
              const date = i - firstDayOfMonth + 1;
              const isCurrentMonth = date > 0 && date <= daysInMonth;
              const isToday = date === todayDate && isThisMonth;
              const cellEvents = calendarEvents.filter((e) => e.date === date && isCurrentMonth);

              return (
                <div key={i} className={`p-1 md:p-2 flex flex-col overflow-hidden transition-colors ${isCurrentMonth ? "bg-surface-elevated hover:bg-surface-hover/50" : "bg-surface-base"}`}>
                  <span
                    className={`relative w-6 h-6 md:w-7 md:h-7 mb-1 flex items-center justify-center rounded-full text-2xs md:text-sm font-semibold ${
                      isToday ? "text-foreground font-bold" : isCurrentMonth ? "text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {isToday && <Mark name="circle" draw stretch width={3.2} className="absolute -inset-1.5 h-[calc(100%+12px)] w-[calc(100%+12px)]" />}
                    {isCurrentMonth ? date : date <= 0 ? new Date(year, month - 1, 0).getDate() + date : date - daysInMonth}
                  </span>

                  <div className="flex-1 overflow-y-auto space-y-1 custom-scrollbar min-h-0">
                    {cellEvents.slice(0, MAX_CHIPS).map((event) => (
                      <EventChip key={event.id} event={event} board={boardName[event.boardId]} />
                    ))}
                  </div>

                  {cellEvents.length > MAX_CHIPS && (
                    <button
                      type="button"
                      onClick={() => setOpenDay(date)}
                      className="mt-0.5 w-full rounded px-1 py-0.5 text-2xs font-medium text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors text-left md:text-center focus-visible:outline-none focus-visible:shadow-focus"
                      aria-label={`Show all ${cellEvents.length} tasks due ${monthName} ${date}`}
                    >
                      +{cellEvents.length - MAX_CHIPS} more
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {openDay !== null && (
        <Dialog
          size="sm"
          title={`Due ${new Date(year, month - 1, openDay).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}`}
          description={`${calendarEvents.filter((e) => e.date === openDay).length} tasks`}
          onClose={() => setOpenDay(null)}
        >
          <ul className="space-y-1.5">
            {calendarEvents
              .filter((e) => e.date === openDay)
              .map((event) => (
                <li key={event.id}>
                  <EventChip event={event} board={boardName[event.boardId]} large />
                </li>
              ))}
          </ul>
        </Dialog>
      )}
    </div>
  );
}

/**
 * A task on the calendar. The board colour is a bar beside the text, never the text
 * colour, so titles stay readable in every theme; the board name is in the label.
 */
function EventChip({
  event,
  board,
  large = false,
}: {
  event: { id: string; title: string; boardId: string; color: string; href: string };
  board?: string;
  large?: boolean;
}) {
  return (
    <Link
      href={event.href}
      title={board ? `${event.title} (${board})` : event.title}
      aria-label={board ? `${event.title}, on ${board}` : event.title}
      className={`group/chip flex items-stretch gap-1.5 rounded-md border border-surface-border bg-surface-elevated hover:border-foreground/25 transition-colors overflow-hidden focus-visible:outline-none focus-visible:shadow-focus ${
        large ? "min-h-9 pr-2" : "min-h-[22px] pr-1.5"
      }`}
    >
      <span className="w-[3px] shrink-0" style={{ background: event.color }} aria-hidden="true" />
      <span className={`flex-1 min-w-0 self-center ${large ? "py-1.5" : "py-0.5"}`}>
        <span className={`block truncate font-medium text-foreground ${large ? "text-sm" : "text-2xs md:text-xs"}`}>{event.title}</span>
        {large && board && <span className="block truncate text-xs text-muted-foreground">{board}</span>}
      </span>
    </Link>
  );
}
