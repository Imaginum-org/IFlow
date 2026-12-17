"use client";

/**
 * The backlog (W4). Scrum boards list the active sprint, future sprints and the backlog; drag an
 * issue to rank it or to plan it into another sprint (rankIssue). Kanban boards list open issues
 * in rank order. Board managers create, start, edit, complete and delete sprints here. Each row
 * also has a "Move to" menu, so planning works without dragging.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronDown, ChevronRight, GripVertical, MoreHorizontal, Plus } from "lucide-react";
import { toast } from "sonner";
import type { Label } from "@prisma/client";
import { Button, Menu, MenuItem, MenuLabel, MenuSeparator, useConfirm } from "@/components/ui";
import { Avatar } from "@/components/shared";
import { StageIcon, stageOf, TypeIcon } from "@/components/shared/StatusGlyphs";
import { useClock } from "@/components/shared/clock";
import { useUIStore } from "@/stores/ui.store";
import type { IssueRow } from "@/lib/issues/query";
import { createSprint, deleteSprint, rankIssue, setTicketSprint } from "@/server/actions/sprint.actions";
import { IssuePanelHost, type PanelUser } from "@/components/board/IssuePanelHost";
import { CompleteSprintDialog, SprintFormDialog, type SprintLite } from "./SprintDialogs";
import { daysLeftLabel } from "./SprintStrip";

const BACKLOG = "backlog";
const cid = (sprintId: string | null) => (sprintId ? `sprint:${sprintId}` : BACKLOG);
const sprintOfContainer = (c: string) => (c === BACKLOG ? null : c.slice("sprint:".length));
type IssueType = "EPIC" | "STORY" | "TASK" | "BUG" | "SUBTASK";

function fmt(d: Date | string | null, timeZone?: string) {
  return d ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone }).format(new Date(d)) : "";
}

// ── A row ────────────────────────────────────────────────────────────────────────────────────

function Row({
  row,
  targets,
  onOpen,
  onMove,
}: {
  row: IssueRow;
  targets: { value: string; label: string }[];
  onOpen: () => void;
  onMove: (container: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: row.id });
  const done = row.status.category === "DONE";
  const here = cid(row.sprint?.state === "CLOSED" ? null : (row.sprint?.id ?? null));
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`group flex items-center gap-2 pl-1 pr-2 h-10 bg-surface-elevated border-b border-surface-border/70 last:border-b-0 hover:bg-surface-hover/60 transition-colors ${isDragging ? "opacity-40" : ""}`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        className="h-7 w-6 flex items-center justify-center rounded text-muted-foreground/60 hover:text-foreground cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        aria-label={`Drag ${row.key} to rank it or move it to a sprint`}
      >
        <GripVertical size={14} />
      </button>
      <TypeIcon type={row.type as IssueType} size={13} />
      <button type="button" onClick={onOpen} className={`text-sm font-medium tabular-nums whitespace-nowrap hover:underline ${done ? "text-muted-foreground line-through" : "text-foreground"}`}>
        {row.key}
      </button>
      <button type="button" onClick={onOpen} className="flex-1 min-w-0 text-left text-sm text-foreground truncate">
        {row.title}
      </button>
      {row.labels.slice(0, 1).map((l) => (
        <span key={l.id} className="hidden lg:inline-flex items-center gap-1 text-2xs text-muted-foreground">
          <span className="w-2 h-2 rounded-full" style={{ background: l.color }} />
          {l.name}
        </span>
      ))}
      <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-muted-foreground w-32 truncate">
        <StageIcon stage={stageOf({ name: row.status.name, category: row.status.category as never })} size={12} />
        <span className="truncate">{row.status.name}</span>
      </span>
      <span className="w-6 flex justify-center">
        {row.assignees[0] ? (
          <span title={row.assignees[0].displayName}>
            <Avatar displayName={row.assignees[0].displayName} avatarColor={row.assignees[0].avatarColor} size="sm" className="!w-5 !h-5" />
          </span>
        ) : null}
      </span>
      <span
        className={`min-w-[28px] h-5 px-1.5 rounded-full text-2xs font-semibold tabular-nums flex items-center justify-center ${
          row.storyPoints === null ? "text-muted-foreground/60" : "bg-surface-hover text-foreground"
        }`}
        title={row.storyPoints === null ? "Not estimated" : `${row.storyPoints} story point${row.storyPoints === 1 ? "" : "s"}`}
      >
        {row.storyPoints ?? "-"}
      </span>
      {targets.length > 1 && (
        <Menu
          label={`Move ${row.key}`}
          align="end"
          className="w-56"
          trigger={(p) => (
            <button
              {...p}
              type="button"
              className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 hover:bg-surface-hover"
              aria-label={`Move ${row.key} to another sprint`}
            >
              <MoreHorizontal size={15} />
            </button>
          )}
        >
          <MenuLabel>Move to</MenuLabel>
          {targets
            .filter((t) => t.value !== here)
            .map((t) => (
              <MenuItem key={t.value} onSelect={() => onMove(t.value)}>
                {t.label}
              </MenuItem>
            ))}
        </Menu>
      )}
    </li>
  );
}

// ── A section (one sprint, or the backlog) ───────────────────────────────────────────────────

function Section({
  id,
  title,
  meta,
  actions,
  ids,
  rowsById,
  empty,
  targets,
  onOpen,
  onMove,
  defaultOpen = true,
}: {
  id: string;
  title: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  ids: string[];
  rowsById: Map<string, IssueRow>;
  empty: string;
  targets: { value: string; label: string }[];
  onOpen: (id: string) => void;
  onMove: (rowId: string, container: string) => void;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const { setNodeRef, isOver } = useDroppable({ id });
  const rows = ids.map((x) => rowsById.get(x)).filter((r): r is IssueRow => !!r);
  const points = rows.reduce((n, r) => n + (r.storyPoints ?? 0), 0);
  return (
    <section aria-label={typeof title === "string" ? title : undefined} className="rounded-xl bg-surface-base p-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1.5">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          {title}
        </button>
        <span className="text-xs text-muted-foreground tabular-nums">
          {rows.length} issue{rows.length === 1 ? "" : "s"}
          {points > 0 && `, ${points} point${points === 1 ? "" : "s"}`}
        </span>
        {meta}
        {actions && <span className="ml-auto flex items-center gap-1.5">{actions}</span>}
      </div>
      {open && (
        <SortableContext id={id} items={ids} strategy={verticalListSortingStrategy}>
          <ul
            ref={setNodeRef}
            className={`mt-1 rounded-lg overflow-hidden min-h-10 transition-[box-shadow,background-color] ${
              rows.length === 0 ? "border border-dashed border-foreground/15" : "shadow-raised"
            } ${isOver ? "shadow-[0_0_0_1.5px_hsl(var(--primary)/0.45)] bg-primary/5" : ""}`}
          >
            {rows.map((r) => (
              <Row key={r.id} row={r} targets={targets} onOpen={() => onOpen(r.id)} onMove={(c) => onMove(r.id, c)} />
            ))}
            {rows.length === 0 && <li className="h-12 px-3 flex items-center justify-center text-sm text-muted-foreground">{empty}</li>}
          </ul>
        </SortableContext>
      )}
    </section>
  );
}

// ── The view ─────────────────────────────────────────────────────────────────────────────────

export function BacklogView({
  board,
  sprints,
  rows,
  truncated,
  canManage,
  users,
  labels,
  columns,
  boardMemberIds,
  currentUserId,
  currentUserRole,
}: {
  board: { id: string; key: string; type: string; sprintLengthDays: number };
  sprints: SprintLite[];
  rows: IssueRow[];
  /** The full count when the list was cut at the backlog limit. */
  truncated: number | null;
  canManage: boolean;
  users: PanelUser[];
  labels: Pick<Label, "id" | "name" | "color">[];
  columns: { id: string; name: string; order: number }[];
  boardMemberIds: string[];
  currentUserId: string;
  currentUserRole: "ADMIN" | "MANAGER" | "MEMBER";
}) {
  const router = useRouter();
  const clock = useClock();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const setOpenTicketId = useUIStore((s) => s.setOpenTicketId);
  const scrum = board.type === "SCRUM";
  const active = sprints.find((s) => s.state === "ACTIVE") ?? null;
  const future = sprints.filter((s) => s.state === "FUTURE");
  const order = useMemo(() => [...(active ? [active] : []), ...future], [active, future]);

  const group = (list: IssueRow[]) => {
    const g: Record<string, string[]> = { [BACKLOG]: [] };
    for (const s of order) g[cid(s.id)] = [];
    for (const r of list) {
      const key = scrum && r.sprint && r.sprint.state !== "CLOSED" ? cid(r.sprint.id) : BACKLOG;
      (g[key] ?? g[BACKLOG]).push(r.id);
    }
    return g;
  };
  const rowsById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const [containers, setContainers] = useState(() => group(rows));
  const before = useRef(containers);
  // Fresh data from the server (after a move, a sprint change, a teammate's edit).
  useEffect(() => {
    setContainers(group(rows));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sprints]);

  const [dragId, setDragId] = useState<string | null>(null);
  const [form, setForm] = useState<{ sprint: SprintLite; mode: "start" | "edit" } | null>(null);
  const [completing, setCompleting] = useState<SprintLite | null>(null);
  const [creating, setCreating] = useState(false);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 3 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const containerOf = (id: string, c = containers) => (id in c ? id : Object.keys(c).find((k) => c[k]!.includes(id)));

  const onDragStart = (e: DragStartEvent) => {
    setDragId(String(e.active.id));
    before.current = containers;
  };
  // Moving across sections while dragging, so the row shows where it will land.
  const onDragOver = (e: DragOverEvent) => {
    const { active: a, over } = e;
    if (!over) return;
    const from = containerOf(String(a.id));
    const to = containerOf(String(over.id));
    if (!from || !to || from === to) return;
    setContainers((c) => {
      const src = c[from]!.filter((x) => x !== a.id);
      const dst = [...c[to]!];
      const overIndex = dst.indexOf(String(over.id));
      dst.splice(overIndex >= 0 ? overIndex : dst.length, 0, String(a.id));
      return { ...c, [from]: src, [to]: dst };
    });
  };

  const persist = async (id: string, next: Record<string, string[]>) => {
    const to = containerOf(id, next)!;
    const list = next[to]!;
    const i = list.indexOf(id);
    const res = await rankIssue({ ticketId: id, sprintId: sprintOfContainer(to), prevId: list[i - 1] ?? null, nextId: list[i + 1] ?? null });
    if (!res.success) {
      toast.error(res.error);
      setContainers(before.current);
      return;
    }
    router.refresh();
  };

  const onDragEnd = (e: DragEndEvent) => {
    setDragId(null);
    const { active: a, over } = e;
    if (!over) {
      setContainers(before.current);
      return;
    }
    const id = String(a.id);
    const to = containerOf(String(over.id));
    if (!to) return;
    let next = containers;
    const list = containers[to]!;
    const from = list.indexOf(id);
    const overIndex = list.indexOf(String(over.id));
    if (from >= 0 && overIndex >= 0 && from !== overIndex) {
      const moved = [...list];
      moved.splice(from, 1);
      moved.splice(overIndex, 0, id);
      next = { ...containers, [to]: moved };
      setContainers(next);
    }
    const was = containerOf(id, before.current);
    const unchanged = was === to && before.current[to]!.indexOf(id) === next[to]!.indexOf(id);
    if (!unchanged) persist(id, next);
  };

  // "Move to" menu: to the top of a sprint, or the top of the backlog.
  const moveTo = async (id: string, container: string) => {
    before.current = containers;
    const sprintId = sprintOfContainer(container);
    const list = containers[container] ?? [];
    const res = list.length
      ? await rankIssue({ ticketId: id, sprintId, prevId: null, nextId: list[0]! })
      : await setTicketSprint({ ticketId: id, sprintId });
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    router.refresh();
  };

  const newSprint = async () => {
    setCreating(true);
    const res = await createSprint({ boardId: board.id });
    setCreating(false);
    if (!res.success) toast.error(res.error);
    else {
      toast.success(`${res.data.name} created`);
      router.refresh();
    }
  };

  const removeSprint = async (s: SprintLite) => {
    const n = containers[cid(s.id)]?.length ?? 0;
    const ok = await confirm({
      title: `Delete ${s.name}?`,
      description: n ? `Its ${n} issue${n === 1 ? "" : "s"} go back to the backlog.` : "It has no issues.",
      confirmLabel: "Delete sprint",
      danger: true,
    });
    if (!ok) return;
    const res = await deleteSprint({ sprintId: s.id });
    if (!res.success) toast.error(res.error);
    else {
      toast.success(`${s.name} deleted`);
      router.refresh();
    }
  };

  const targets = [...order.map((s) => ({ value: cid(s.id), label: s.name })), { value: BACKLOG, label: "Backlog" }];
  const dragRow = dragId ? rowsById.get(dragId) : null;
  const tz = clock?.timeZone;

  const sprintActions = (s: SprintLite, isActive: boolean, canStart: boolean) =>
    canManage ? (
      <>
        {isActive ? (
          <Button size="sm" onClick={() => setCompleting(s)}>
            Complete sprint
          </Button>
        ) : (
          <Button
            size="sm"
            variant={canStart ? "primary" : "secondary"}
            disabled={!canStart || !(containers[cid(s.id)]?.length ?? 0)}
            title={!canStart ? "Complete the active sprint first" : !(containers[cid(s.id)]?.length ?? 0) ? "Add issues to start it" : undefined}
            onClick={() => setForm({ sprint: s, mode: "start" })}
          >
            Start sprint
          </Button>
        )}
        <Menu
          label={`${s.name} actions`}
          align="end"
          className="w-44"
          trigger={(p) => (
            <button {...p} type="button" className="h-8 w-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover" aria-label={`${s.name} actions`}>
              <MoreHorizontal size={15} />
            </button>
          )}
        >
          <MenuItem onSelect={() => setForm({ sprint: s, mode: "edit" })}>Edit sprint</MenuItem>
          {!isActive && (
            <>
              <MenuSeparator />
              <MenuItem danger onSelect={() => removeSprint(s)}>
                Delete sprint
              </MenuItem>
            </>
          )}
        </Menu>
      </>
    ) : null;

  return (
    <div className="flex-1 overflow-auto">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => (setDragId(null), setContainers(before.current))}>
        <div className="px-4 sm:px-6 py-4 space-y-4 animate-fade-in">
          {scrum &&
            order.map((s) => {
              const isActive = s.state === "ACTIVE";
              const left = isActive ? daysLeftLabel(s.endDate, clock?.now ?? null) : null;
              return (
                <Section
                  key={s.id}
                  id={cid(s.id)}
                  title={
                    <>
                      {s.name}
                      {isActive && <span className="ml-1 px-1.5 py-px rounded-full bg-primary/10 text-2xs font-medium text-primary">Active</span>}
                    </>
                  }
                  meta={
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {s.startDate && s.endDate ? `${fmt(s.startDate, tz)} to ${fmt(s.endDate, tz)}` : "Not started"}
                      {left && `, ${left.toLowerCase()}`}
                      {s.goal && <span className="ml-2 hidden md:inline" title={s.goal}>Goal: {s.goal.length > 60 ? `${s.goal.slice(0, 60)}…` : s.goal}</span>}
                    </span>
                  }
                  actions={sprintActions(s, isActive, !active && s.id === future[0]?.id)}
                  ids={containers[cid(s.id)] ?? []}
                  rowsById={rowsById}
                  empty={isActive ? "Nothing left in this sprint." : "Drag issues here from the backlog to plan this sprint."}
                  targets={targets}
                  onOpen={setOpenTicketId}
                  onMove={moveTo}
                />
              );
            })}

          <Section
            id={BACKLOG}
            title="Backlog"
            actions={
              scrum && canManage ? (
                <Button size="sm" onClick={newSprint} loading={creating}>
                  <Plus size={14} />
                  Create sprint
                </Button>
              ) : null
            }
            ids={containers[BACKLOG] ?? []}
            rowsById={rowsById}
            empty={scrum ? "The backlog is empty. New issues land here." : "No open issues."}
            targets={scrum ? targets : []}
            onOpen={setOpenTicketId}
            onMove={moveTo}
          />

          {truncated && (
            <p className="text-xs text-muted-foreground text-center">
              Showing the top {rows.length} of {truncated} issues. Use the List tab to filter the rest.
            </p>
          )}
          {scrum && order.length === 0 && canManage && (
            <p className="text-sm text-muted-foreground text-center">Create a sprint, drag issues into it, then start it. The board shows the running sprint.</p>
          )}
        </div>
        <DragOverlay>
          {dragRow ? (
            <div className="flex items-center gap-2 h-10 px-3 rounded-lg border border-surface-border bg-surface-elevated shadow-lg text-sm">
              <TypeIcon type={dragRow.type as IssueType} size={13} />
              <span className="font-medium tabular-nums">{dragRow.key}</span>
              <span className="truncate text-foreground">{dragRow.title}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {form && <SprintFormDialog sprint={form.sprint} mode={form.mode} sprintLengthDays={board.sprintLengthDays} issueCount={containers[cid(form.sprint.id)]?.length} onClose={() => setForm(null)} />}
      {completing && <CompleteSprintDialog sprint={completing} onClose={() => setCompleting(null)} />}
      {confirmDialog}

      <IssuePanelHost
        scopeKey={`${board.id}:backlog`}
        allUsers={users}
        allLabels={labels}
        allColumns={columns}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        boardMemberIds={boardMemberIds}
      />
    </div>
  );
}
