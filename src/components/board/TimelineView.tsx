"use client";

/**
 * The Timeline (Jira's roadmap): epics with their issues, each a bar from its start date to its
 * due date. Drag a bar to move it, or its ends to change the dates; click a name to open it.
 * An epic without dates of its own shows the span of its issues, dashed.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, CalendarPlus } from "lucide-react";
import { toast } from "sonner";
import type { Column, Label } from "@prisma/client";
import { IssuePanelHost, type PanelUser } from "./IssuePanelHost";
import { TypeIcon } from "@/components/shared/StatusGlyphs";
import { Avatar } from "@/components/shared/Avatar";
import { useUIStore } from "@/stores/ui.store";
import { setStartDate } from "@/server/actions/planning.actions";
import { updateTicket } from "@/server/actions/ticket.actions";
import { barOf, chartRange, coverOf, dayAt, dayIndex, dragSpan, monthsIn, type Span } from "@/lib/board/timeline";
import { cn } from "@/lib/utils";

export type TimelineIssue = {
  id: string;
  key: string;
  title: string;
  type: "EPIC" | "STORY" | "TASK" | "BUG" | "SUBTASK";
  startDate: string | null;
  dueDate: string | null;
  parentId: string | null;
  category: string;
  assignee: { displayName: string; avatarColor: string } | null;
};

type Scale = "weeks" | "months" | "quarters";
const DAY_WIDTH: Record<Scale, number> = { weeks: 30, months: 11, quarters: 4 };
const ROW = 40;
const LEFT = 300;

const barColor = (i: TimelineIssue) =>
  i.type === "EPIC" ? "bg-violet-500" : i.category === "DONE" ? "bg-emerald-500" : i.category === "IN_PROGRESS" || i.category === "IN_REVIEW" ? "bg-blue-500" : "bg-slate-400 dark:bg-slate-500";

type Drag = { id: string; mode: "move" | "start" | "end"; x0: number; span: Span; delta: number };

export function TimelineView({
  board,
  issues: initial,
  columns,
  users,
  labels,
  boardMemberIds,
  currentUserId,
  currentUserRole,
}: {
  board: { id: string; key: string };
  issues: TimelineIssue[];
  columns: Pick<Column, "id" | "name" | "order" | "category">[];
  users: PanelUser[];
  labels: Pick<Label, "id" | "name" | "color">[];
  boardMemberIds: string[];
  currentUserId: string;
  currentUserRole: "ADMIN" | "MANAGER" | "MEMBER";
}) {
  const router = useRouter();
  const setOpenTicketId = useUIStore((s) => s.setOpenTicketId);
  const [issues, setIssues] = useState(initial);
  useEffect(() => setIssues(initial), [initial]);
  const [scale, setScale] = useState<Scale>("months");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<Drag | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Day positions depend on the viewer's own calendar, so the chart is drawn in the browser.
  const today = useMemo(() => new Date(), []);
  const { origin, days } = useMemo(
    () => chartRange(issues.flatMap((i) => [i.startDate, i.dueDate]).filter((d): d is string => !!d).map((d) => new Date(d)), today),
    // Recomputed only when the issue list itself changes (not while dragging).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initial, today]
  );
  const w = DAY_WIDTH[scale];
  const todayAt = dayIndex(today, origin);

  // Rows: each epic, then its issues; then the issues with dates that aren't in an epic.
  const rows = useMemo(() => {
    const epics = issues.filter((i) => i.type === "EPIC");
    const epicIds = new Set(epics.map((e) => e.id));
    const children = new Map<string, TimelineIssue[]>();
    for (const i of issues) if (i.parentId && epicIds.has(i.parentId)) children.set(i.parentId, [...(children.get(i.parentId) ?? []), i]);
    const loose = issues.filter((i) => i.type !== "EPIC" && !(i.parentId && epicIds.has(i.parentId)) && (i.startDate || i.dueDate));
    const out: { issue: TimelineIssue; depth: number; childCount?: number; cover?: Span | null }[] = [];
    for (const e of epics) {
      const kids = children.get(e.id) ?? [];
      out.push({ issue: e, depth: 0, childCount: kids.length, cover: coverOf(kids.map((k) => barOf(k, origin))) });
      if (!collapsed.has(e.id)) for (const k of kids) out.push({ issue: k, depth: 1 });
    }
    return { out, loose, undated: issues.filter((i) => i.type !== "EPIC" && !(i.parentId && epicIds.has(i.parentId)) && !i.startDate && !i.dueDate).length };
  }, [issues, collapsed, origin]);

  // Start scrolled to a week before today.
  useEffect(() => {
    if (mounted && scrollRef.current) scrollRef.current.scrollLeft = Math.max(0, (todayAt - 7) * w);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, scale]);

  const save = async (issue: TimelineIssue, span: Span) => {
    const before = issue;
    const start = dayAt(origin, span.start);
    const due = dayAt(origin, span.end);
    const startIso = start.toISOString();
    const dueIso = due.toISOString();
    setIssues((all) => all.map((i) => (i.id === issue.id ? { ...i, startDate: startIso, dueDate: dueIso } : i)));
    const [a, b] = await Promise.all([
      before.startDate && dayIndex(new Date(before.startDate), origin) === span.start ? Promise.resolve({ success: true as const }) : setStartDate({ ticketId: issue.id, startDate: startIso }),
      before.dueDate && dayIndex(new Date(before.dueDate), origin) === span.end ? Promise.resolve({ success: true as const }) : updateTicket({ ticketId: issue.id, changes: { dueDate: dueIso } }),
    ]).catch(() => [{ success: false as const, error: "Check your connection and try again." }, { success: true as const }]);
    const failed = [a, b].find((r) => !r.success) as { success: false; error: string } | undefined;
    if (failed) {
      setIssues((all) => all.map((i) => (i.id === issue.id ? before : i)));
      toast.error(failed.error || "Couldn't change the dates");
      return;
    }
    const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
    toast.success(`${issue.key}: ${fmt.format(start)} → ${fmt.format(due)}`);
  };

  const onPointerDown = (e: React.PointerEvent, issue: TimelineIssue, span: Span, mode: Drag["mode"]) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id: issue.id, mode, x0: e.clientX, span, delta: 0 });
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const delta = Math.round((e.clientX - drag.x0) / w);
    if (delta !== drag.delta) setDrag({ ...drag, delta });
  };
  const onPointerUp = () => {
    if (!drag) return;
    const issue = issues.find((i) => i.id === drag.id);
    const d = drag;
    setDrag(null);
    if (!issue) return;
    if (d.delta === 0) {
      if (d.mode === "move") setOpenTicketId(issue.id);
      return;
    }
    save(issue, dragSpan(d.span, d.mode, d.delta));
  };

  /** Arrow keys move a focused bar by a day (Shift: change only the due date). */
  const onBarKey = (e: React.KeyboardEvent, issue: TimelineIssue, span: Span) => {
    if (e.key === "Enter") return setOpenTicketId(issue.id);
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    save(issue, dragSpan(span, e.shiftKey ? "end" : "move", e.key === "ArrowRight" ? 1 : -1));
  };

  const months = useMemo(() => monthsIn(origin, days), [origin, days]);
  const width = days * w;

  const renderBar = (issue: TimelineIssue, own: Span | null, cover: Span | null | undefined) => {
    const base = own ?? cover ?? null;
    if (!base) {
      return (
        <button
          type="button"
          onClick={() => setOpenTicketId(issue.id)}
          className="absolute top-1/2 -translate-y-1/2 flex items-center gap-1 text-2xs text-tertiary hover:text-foreground opacity-0 group-hover/row:opacity-100 transition-opacity"
          style={{ left: Math.max(0, todayAt * w + 6) }}
        >
          <CalendarPlus size={12} /> Add dates
        </button>
      );
    }
    const span = drag && drag.id === issue.id ? dragSpan(drag.span, drag.mode, drag.delta) : base;
    const derived = !own;
    return (
      <div
        role="button"
        tabIndex={0}
        aria-label={`${issue.key} ${issue.title}: ${dayAt(origin, span.start).toDateString()} to ${dayAt(origin, span.end).toDateString()}. Arrow keys move it a day.`}
        onPointerDown={(e) => onPointerDown(e, issue, base, "move")}
        onKeyDown={(e) => onBarKey(e, issue, base)}
        className={cn(
          "group/bar absolute top-1/2 -translate-y-1/2 h-6 rounded-md cursor-grab active:cursor-grabbing touch-none flex items-center focus-visible:outline-none focus-visible:shadow-focus",
          derived ? "border-2 border-dashed border-violet-400/70 bg-violet-500/10" : cn(barColor(issue), "shadow-sm"),
          drag?.id === issue.id && "ring-2 ring-primary/50 z-10"
        )}
        style={{ left: span.start * w + 1, width: Math.max(w, (span.end - span.start + 1) * w) - 2 }}
        title={`${issue.key} ${issue.title}`}
      >
        <span
          onPointerDown={(e) => onPointerDown(e, issue, base, "start")}
          className="absolute left-0 inset-y-0 w-2 cursor-ew-resize rounded-l-md opacity-0 group-hover/bar:opacity-100 bg-black/15"
          aria-hidden="true"
        />
        {(span.end - span.start + 1) * w > 80 && (
          <span className={cn("px-2 text-2xs font-medium truncate pointer-events-none", derived ? "text-violet-700 dark:text-violet-300" : "text-white")}>{issue.title}</span>
        )}
        <span
          onPointerDown={(e) => onPointerDown(e, issue, base, "end")}
          className="absolute right-0 inset-y-0 w-2 cursor-ew-resize rounded-r-md opacity-0 group-hover/bar:opacity-100 bg-black/15"
          aria-hidden="true"
        />
      </div>
    );
  };

  const row = (issue: TimelineIssue, depth: number, extra?: { childCount?: number; cover?: Span | null }) => (
    <div key={issue.id} className="group/row flex border-b border-surface-border/60 hover:bg-surface-hover/40" style={{ height: ROW }}>
      <div className="sticky left-0 z-10 shrink-0 flex items-center gap-1.5 pr-2 bg-background group-hover/row:bg-surface-base border-r border-surface-border" style={{ width: LEFT, paddingLeft: 12 + depth * 22 }}>
        {issue.type === "EPIC" ? (
          <button
            type="button"
            onClick={() => setCollapsed((c) => {
              const n = new Set(c);
              if (n.has(issue.id)) n.delete(issue.id);
              else n.add(issue.id);
              return n;
            })}
            className="w-5 h-5 flex items-center justify-center rounded text-muted-foreground hover:text-foreground disabled:opacity-30"
            aria-label={collapsed.has(issue.id) ? `Show ${issue.title}'s issues` : `Hide ${issue.title}'s issues`}
            aria-expanded={!collapsed.has(issue.id)}
            disabled={!extra?.childCount}
          >
            {collapsed.has(issue.id) ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </button>
        ) : (
          <span className="w-5" />
        )}
        <TypeIcon type={issue.type} size={14} />
        <button type="button" onClick={() => setOpenTicketId(issue.id)} className="min-w-0 flex-1 flex items-baseline gap-1.5 text-left text-sm hover:text-primary">
          <span className={cn("text-xs font-medium tabular-nums text-muted-foreground shrink-0", issue.category === "DONE" && "line-through")}>{issue.key}</span>
          <span className="truncate text-foreground">{issue.title}</span>
        </button>
        {issue.type === "EPIC" && extra?.childCount ? <span className="text-2xs text-muted-foreground tabular-nums">{extra.childCount}</span> : null}
        {issue.assignee && <Avatar displayName={issue.assignee.displayName} avatarColor={issue.assignee.avatarColor} size="xs" />}
      </div>
      <div className="relative shrink-0" style={{ width }}>
        {renderBar(issue, barOf(issue, origin), extra?.cover)}
      </div>
    </div>
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col px-4 sm:px-6 pt-3 pb-4">
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <p className="text-sm text-muted-foreground">Drag a bar to move it, or its ends to change the start or due date.</p>
        <div role="radiogroup" aria-label="Zoom" className="ml-auto inline-flex p-0.5 rounded-lg bg-surface-base">
          {(["weeks", "months", "quarters"] as const).map((s) => (
            <button
              key={s}
              role="radio"
              aria-checked={scale === s}
              onClick={() => setScale(s)}
              className={cn("h-7 px-3 rounded-md text-sm capitalize transition-colors", scale === s ? "bg-surface-elevated text-foreground font-medium shadow-raised" : "text-muted-foreground hover:text-foreground")}
            >
              {s}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => scrollRef.current && (scrollRef.current.scrollLeft = Math.max(0, (todayAt - 7) * w))} className="h-8 px-3 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-surface-hover">
          Today
        </button>
      </div>

      {!mounted ? (
        <div className="flex-1 rounded-xl bg-surface-base animate-pulse" />
      ) : rows.out.length === 0 && rows.loose.length === 0 ? (
        <div className="flex-1 rounded-xl bg-surface-base flex flex-col items-center justify-center text-center p-8">
          <p className="text-base font-medium text-foreground">Nothing on the timeline yet</p>
          <p className="mt-1 text-sm text-muted-foreground max-w-md">Create an epic, or give issues a start and due date. They appear here as bars you can drag.</p>
        </div>
      ) : (
        <div
          ref={scrollRef}
          className="flex-1 min-h-0 overflow-auto rounded-xl border border-surface-border bg-background select-none"
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => setDrag(null)}
        >
          <div className="relative" style={{ width: LEFT + width }}>
            {/* Header: months, then days or weeks */}
            <div className="sticky top-0 z-20 flex bg-surface-base border-b border-surface-border" style={{ height: 52 }}>
              <div className="sticky left-0 z-10 shrink-0 bg-surface-base border-r border-surface-border flex items-end px-3 pb-2 text-2xs font-semibold uppercase tracking-[0.05em] text-muted-foreground" style={{ width: LEFT }}>
                Work
              </div>
              <div className="relative shrink-0" style={{ width }}>
                {months.map((m) => (
                  <div key={m.start} className="absolute top-0 h-6 flex items-center px-2 text-xs font-semibold text-foreground border-l border-surface-border" style={{ left: m.start * w, width: m.length * w }}>
                    <span className="truncate">{m.label}</span>
                  </div>
                ))}
                {Array.from({ length: days }, (_, d) => {
                  const date = dayAt(origin, d);
                  const show = scale === "weeks" ? true : scale === "months" ? date.getDay() === 1 : false;
                  if (!show) return null;
                  return (
                    <span key={d} className={cn("absolute bottom-1.5 text-2xs tabular-nums -translate-x-1/2", d === todayAt ? "text-primary font-semibold" : "text-muted-foreground")} style={{ left: d * w + w / 2 }}>
                      {date.getDate()}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Weekends and the today line, behind the rows */}
            <div className="absolute pointer-events-none" style={{ left: LEFT, top: 52, bottom: 0, width }} aria-hidden="true">
              {scale !== "quarters" &&
                Array.from({ length: days }, (_, d) => {
                  const wd = dayAt(origin, d).getDay();
                  return wd === 0 || wd === 6 ? <span key={d} className="absolute inset-y-0 bg-foreground/[0.025]" style={{ left: d * w, width: w }} /> : null;
                })}
              {months.map((m) => (
                <span key={m.start} className="absolute inset-y-0 w-px bg-surface-border/70" style={{ left: m.start * w }} />
              ))}
              {todayAt >= 0 && todayAt < days && <span className="absolute inset-y-0 w-0.5 bg-primary/70 rounded-full" style={{ left: todayAt * w + w / 2 }} />}
            </div>

            <div className="relative">
              {rows.out.map((r) => row(r.issue, r.depth, { childCount: r.childCount, cover: r.cover }))}
              {rows.loose.length > 0 && (
                <>
                  <div className="flex border-b border-surface-border/60 bg-surface-base/60" style={{ height: 32 }}>
                    <div className="sticky left-0 shrink-0 flex items-center px-3 text-2xs font-semibold uppercase tracking-[0.05em] text-muted-foreground bg-surface-base border-r border-surface-border" style={{ width: LEFT }}>
                      Not in an epic
                    </div>
                  </div>
                  {rows.loose.map((i) => row(i, 0))}
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {mounted && rows.undated > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          {rows.undated} issue{rows.undated === 1 ? "" : "s"} outside epics have no dates and aren&apos;t shown.
        </p>
      )}

      <IssuePanelHost
        scopeKey={`timeline-${board.id}`}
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
