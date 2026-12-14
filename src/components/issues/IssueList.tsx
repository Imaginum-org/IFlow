"use client";

/**
 * The list view (W3), for one board's List tab and for /issues across boards. Rows come from
 * the server page (filters in the address); more pages load on demand. Select issues to bulk
 * edit them, export what the filters show as CSV, save filters, and click a row to open it.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Download, GitPullRequest, SearchX } from "lucide-react";
import { toast } from "sonner";
import type { Label } from "@prisma/client";
import { Button, EmptyState, Spinner } from "@/components/ui";
import { Avatar } from "@/components/shared";
import { PriorityIcon, PRIORITY_LABEL, StageIcon, stageOf, TYPE_LABEL, TypeIcon } from "@/components/shared/StatusGlyphs";
import { COLUMN_CATEGORIES } from "@/lib/columns";
import { defaultDir, type SortKey } from "@/lib/issues/filters";
import type { IssueRow } from "@/lib/issues/query";
import { useUIStore } from "@/stores/ui.store";
import { useClock } from "@/components/shared/clock";
import { loadIssuePage } from "@/server/actions/issues.actions";
import { IssuePanelHost, type PanelUser } from "@/components/board/IssuePanelHost";
import { FilterBar, useUrlFilters, type FilterOption } from "./FilterBar";
import { SavedFilters } from "./SavedFilters";
import { BulkBar } from "./BulkBar";

const MAX_SELECT = 100;
type Ticket = { type: "EPIC" | "STORY" | "TASK" | "BUG" | "SUBTASK"; priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT" };

export type ListSprint = { id: string; name: string; state: string };

function dueLabel(iso: string | null, timeZone?: string) {
  return iso ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone }).format(new Date(iso)) : "";
}

function Initial({ color }: { color: string }) {
  return <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: color }} />;
}

export function IssueList({
  rows: initialRows,
  total,
  hasMore: initialHasMore,
  board,
  boards,
  columns,
  sprints,
  users,
  labels,
  boardMemberIds,
  currentUserId,
  currentUserRole,
}: {
  rows: IssueRow[];
  total: number | null;
  hasMore: boolean;
  /** One board's list; null for /issues. */
  board: { id: string; key: string; type: string } | null;
  /** /issues: the boards the viewer can open. */
  boards?: { id: string; name: string; key: string }[];
  /** One board's columns. */
  columns?: { id: string; name: string; order: number; category: string }[];
  /** One Scrum board's open and recent sprints. */
  sprints?: ListSprint[];
  users: PanelUser[];
  labels: Pick<Label, "id" | "name" | "color">[];
  boardMemberIds?: string[];
  currentUserId: string;
  currentUserRole: "ADMIN" | "MANAGER" | "MEMBER";
}) {
  const router = useRouter();
  const clock = useClock();
  const { filters, query, set, replace, pending } = useUrlFilters();
  const setOpenTicketId = useUIStore((s) => s.setOpenTicketId);
  const openTicketId = useUIStore((s) => s.openTicketId);
  const [rows, setRows] = useState(initialRows);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const lastClicked = useRef<string | null>(null);
  const scrum = board?.type === "SCRUM";

  // New results from the server (filters changed, or a refresh after an edit).
  useEffect(() => {
    setRows(initialRows);
    setHasMore(initialHasMore);
  }, [initialRows, initialHasMore]);
  // A new filter is a new list: drop a selection the person can no longer see.
  useEffect(() => setSelected(new Set()), [query]);

  // ── Filter and bulk options ────────────────────────────────────────────────────────────────
  const activeUsers = useMemo(() => users.filter((u) => u.isActive !== false), [users]);
  const people: FilterOption[] = useMemo(() => {
    const allowed = boardMemberIds ? new Set(boardMemberIds) : null;
    return activeUsers
      .filter((u) => !allowed || allowed.has(u.id) || u.role === "ADMIN")
      .map((u) => ({ value: u.id, label: u.displayName, icon: <Avatar displayName={u.displayName} avatarColor={u.avatarColor} size="sm" className="!w-5 !h-5" /> }));
  }, [activeUsers, boardMemberIds]);
  const statusOptions = useMemo(
    () =>
      columns
        ? { key: "column" as const, options: columns.map((c) => ({ value: c.id, label: c.name, icon: <StageIcon stage={stageOf({ name: c.name, category: c.category as never })} size={13} /> })) }
        : {
            key: "status" as const,
            options: COLUMN_CATEGORIES.map((c) => ({ value: c.value, label: c.label, icon: <StageIcon stage={stageOf({ name: c.label, category: c.value })} size={13} /> })),
          },
    [columns],
  );
  const labelOptions = useMemo(() => labels.map((l) => ({ value: l.id, label: l.name, icon: <Initial color={l.color} /> })), [labels]);
  const openSprints = useMemo(() => (sprints ?? []).filter((s) => s.state !== "CLOSED"), [sprints]);
  const filterOptions = {
    assignee: [
      { value: "me", label: "Me" },
      { value: "none", label: "Unassigned" },
      ...activeUsers.filter((u) => u.id !== currentUserId).map((u) => ({ value: u.id, label: u.displayName, icon: <Avatar displayName={u.displayName} avatarColor={u.avatarColor} size="sm" className="!w-5 !h-5" /> })),
    ],
    status: statusOptions,
    type: (["STORY", "TASK", "BUG", "EPIC", "SUBTASK"] as const).map((t) => ({ value: t, label: TYPE_LABEL[t], icon: <TypeIcon type={t} size={13} /> })),
    priority: (["URGENT", "HIGH", "MEDIUM", "LOW"] as const).map((p) => ({ value: p, label: PRIORITY_LABEL[p], icon: <PriorityIcon priority={p} size={13} /> })),
    label: labelOptions,
    sprint: scrum
      ? [
          { value: "active", label: "Active sprint" },
          { value: "none", label: "Backlog (no sprint)" },
          ...(sprints ?? []).map((s) => ({ value: s.id, label: s.name, hint: s.state === "CLOSED" ? "completed" : s.state === "ACTIVE" ? "active" : undefined })),
        ]
      : board
        ? undefined
        : [
            { value: "active", label: "In an active sprint" },
            { value: "none", label: "Not in a sprint" },
          ],
    board: boards?.map((b) => ({ value: b.id, label: b.name, hint: b.key })),
  };

  // ── Selection ──────────────────────────────────────────────────────────────────────────────
  const toggle = (id: string, shift: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const on = !prev.has(id);
      const ids = [id];
      if (shift && lastClicked.current) {
        const a = rows.findIndex((r) => r.id === lastClicked.current);
        const b = rows.findIndex((r) => r.id === id);
        if (a >= 0 && b >= 0) ids.splice(0, 1, ...rows.slice(Math.min(a, b), Math.max(a, b) + 1).map((r) => r.id));
      }
      for (const x of ids) {
        if (on && next.size >= MAX_SELECT && !next.has(x)) {
          toast.error(`Select up to ${MAX_SELECT} issues at a time`);
          break;
        }
        if (on) next.add(x);
        else next.delete(x);
      }
      return next;
    });
    lastClicked.current = id;
  };
  const allOnPage = rows.length > 0 && rows.slice(0, MAX_SELECT).every((r) => selected.has(r.id));
  const toggleAll = () => setSelected(allOnPage ? new Set() : new Set(rows.slice(0, MAX_SELECT).map((r) => r.id)));

  const loadMore = async () => {
    setLoadingMore(true);
    const res = await loadIssuePage({ boardId: board?.id ?? null, query, offset: rows.length });
    setLoadingMore(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    setRows((prev) => {
      const seen = new Set(prev.map((r) => r.id));
      return [...prev, ...res.data.rows.filter((r) => !seen.has(r.id))];
    });
    setHasMore(res.data.hasMore);
  };

  const sortBy = (key: SortKey) => set(filters.sort === key ? { sort: key, dir: filters.dir === "asc" ? "desc" : "asc" } : { sort: key, dir: defaultDir(key) });
  const SortHead = ({ k, children, className = "" }: { k: SortKey; children: React.ReactNode; className?: string }) => {
    const on = filters.sort === k;
    return (
      <th scope="col" aria-sort={on ? (filters.dir === "asc" ? "ascending" : "descending") : "none"} className={`px-3 py-2.5 font-medium ${className}`}>
        <button type="button" onClick={() => sortBy(k)} className={`inline-flex items-center gap-1 hover:text-foreground ${on ? "text-foreground" : ""}`}>
          {children}
          {on && (filters.dir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
        </button>
      </th>
    );
  };

  const exportHref = `/api/issues/export?${query}${board ? `${query ? "&" : ""}boardId=${board.id}` : ""}`;
  const shown = total ?? rows.length;
  const now = clock?.now ?? null;

  return (
    <div className="flex flex-col min-h-0 flex-1">
      <div className="flex-shrink-0 px-4 sm:px-6 py-3 border-b border-surface-border">
        <FilterBar options={filterOptions}>
          <SavedFilters boardId={board?.id ?? null} query={query} onApply={(q) => replace(q)} />
          <a
            href={exportHref}
            download
            className="h-8 px-3 rounded-lg border border-surface-border text-sm flex items-center gap-1.5 text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            onClick={() => toast("Preparing the CSV…", { duration: 2000 })}
          >
            <Download size={14} />
            Export CSV
          </a>
        </FilterBar>
      </div>

      <div className="flex-1 overflow-auto relative">
        {rows.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={<SearchX size={22} />}
              title={query.replace(/(^|&)(sort|dir)=[^&]*/g, "") ? "No issues match these filters" : "No issues yet"}
              description={query ? "Try fewer filters, or clear them." : "Create an issue and it shows up here."}
            />
          </div>
        ) : (
          <table className={`w-full min-w-[860px] text-sm transition-opacity ${pending ? "opacity-60" : ""}`}>
            <thead className="sticky top-0 z-10 bg-surface-base text-left text-xs text-muted-foreground border-b border-surface-border">
              <tr>
                <th scope="col" className="w-10 pl-4 sm:pl-6 pr-1 py-2.5">
                  <input type="checkbox" checked={allOnPage} onChange={toggleAll} aria-label={allOnPage ? "Clear selection" : "Select all shown issues"} className="accent-[hsl(var(--primary))]" />
                </th>
                <SortHead k="key" className="w-28">Key</SortHead>
                <th scope="col" className="px-3 py-2.5 font-medium">Summary</th>
                <th scope="col" className="px-3 py-2.5 font-medium w-36">Status</th>
                <th scope="col" className="px-3 py-2.5 font-medium w-40">Assignee</th>
                <SortHead k="priority" className="w-28">Priority</SortHead>
                <SortHead k="points" className="w-20">Points</SortHead>
                {(scrum || !board) && <th scope="col" className="px-3 py-2.5 font-medium w-36">Sprint</th>}
                <SortHead k="due" className="w-24">Due</SortHead>
                <SortHead k="updated" className="w-28 pr-4 sm:pr-6">Updated</SortHead>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {rows.map((r) => {
                const on = selected.has(r.id);
                const done = r.status.category === "DONE";
                const overdue = !!r.dueDate && !done && now !== null && new Date(r.dueDate).getTime() < now;
                return (
                  <tr
                    key={r.id}
                    onClick={() => setOpenTicketId(r.id)}
                    className={`cursor-pointer transition-colors ${on ? "bg-primary/5" : "hover:bg-surface-hover/60"} ${openTicketId === r.id ? "bg-surface-hover" : ""}`}
                  >
                    <td className="pl-4 sm:pl-6 pr-1 py-2" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => {}}
                        onClick={(e) => toggle(r.id, e.shiftKey)}
                        aria-label={`Select ${r.key}`}
                        className="accent-[hsl(var(--primary))]"
                      />
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <TypeIcon type={r.type as Ticket["type"]} size={13} />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenTicketId(r.id);
                          }}
                          className={`font-medium tabular-nums hover:underline ${done ? "text-muted-foreground line-through decoration-muted-foreground/50" : "text-foreground"}`}
                        >
                          {r.key}
                        </button>
                      </span>
                    </td>
                    <td className="px-3 py-2 max-w-0 w-full">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="truncate text-foreground">{r.title}</span>
                        {r.parentKey && <span className="flex-shrink-0 text-2xs text-muted-foreground tabular-nums">in {r.parentKey}</span>}
                        {r.pullRequests > 0 && (
                          <span className="flex-shrink-0 inline-flex items-center gap-0.5 text-2xs text-muted-foreground tabular-nums" title={`${r.pullRequests} pull request${r.pullRequests === 1 ? "" : "s"} on GitHub`}>
                            <GitPullRequest size={11} />
                            {r.pullRequests}
                          </span>
                        )}
                        {r.labels.slice(0, 2).map((l) => (
                          <span key={l.id} className="hidden xl:inline-flex flex-shrink-0 items-center gap-1 text-2xs text-muted-foreground">
                            <Initial color={l.color} />
                            {l.name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 text-foreground">
                        <StageIcon stage={stageOf({ name: r.status.name, category: r.status.category as never })} size={13} />
                        <span className="truncate max-w-[110px]">{r.status.name}</span>
                      </span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {r.assignees.length ? (
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <Avatar displayName={r.assignees[0]!.displayName} avatarColor={r.assignees[0]!.avatarColor} size="sm" className="!w-5 !h-5" />
                          <span className="truncate max-w-[100px] text-foreground">{r.assignees[0]!.displayName}</span>
                          {r.assignees.length > 1 && <span className="text-2xs text-muted-foreground">+{r.assignees.length - 1}</span>}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Unassigned</span>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 text-foreground">
                        <PriorityIcon priority={r.priority as Ticket["priority"]} size={13} />
                        {PRIORITY_LABEL[r.priority as Ticket["priority"]]}
                      </span>
                    </td>
                    <td className="px-3 py-2 tabular-nums text-foreground">{r.storyPoints ?? <span className="text-muted-foreground">-</span>}</td>
                    {(scrum || !board) && (
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className={`truncate max-w-[120px] inline-block align-bottom ${r.sprint ? "text-foreground" : "text-muted-foreground"}`}>
                          {r.sprint?.name ?? (scrum ? "Backlog" : "-")}
                        </span>
                      </td>
                    )}
                    <td className={`px-3 py-2 whitespace-nowrap tabular-nums ${overdue ? "text-red-600 dark:text-red-400 font-medium" : "text-muted-foreground"}`}>
                      {dueLabel(r.dueDate, clock?.timeZone) || "-"}
                    </td>
                    <td className="px-3 py-2 pr-4 sm:pr-6 whitespace-nowrap tabular-nums text-muted-foreground">{dueLabel(r.updatedAt, clock?.timeZone)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {rows.length > 0 && (
          <div className="flex items-center justify-center gap-3 py-4 text-xs text-muted-foreground tabular-nums">
            <span>
              Showing {rows.length} of {shown}
            </span>
            {hasMore && (
              <Button size="sm" onClick={loadMore} loading={loadingMore}>
                Load more
              </Button>
            )}
            {pending && <Spinner size={14} />}
          </div>
        )}

        {selected.size > 0 && (
          <BulkBar
            selectedIds={[...selected]}
            onClear={() => setSelected(new Set())}
            onDone={() => {
              setSelected(new Set());
              router.refresh();
            }}
            status={statusOptions}
            people={people}
            labels={labelOptions}
            sprints={scrum ? [{ value: "", label: "Backlog" }, ...openSprints.map((s) => ({ value: s.id, label: s.name }))] : undefined}
          />
        )}
      </div>

      <IssuePanelHost
        scopeKey={board?.id ?? "issues"}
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
