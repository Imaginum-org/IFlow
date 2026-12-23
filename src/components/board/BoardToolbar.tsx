"use client";

/**
 * The board's toolbar, laid out like Jira's: search, people, quick filters ("Only my issues",
 * "Recently updated"), filter dropdowns and Group by. Everything here only hides cards or groups
 * them; dragging works the same with any filter on.
 */
import { Check, Rows3, Search, X } from "lucide-react";
import { Input, Menu, MenuItem, MenuLabel } from "@/components/ui";
import { MultiFilter, type FilterOption } from "@/components/issues/FilterBar";
import { PriorityIcon, PRIORITY_LABEL, TYPE_LABEL, TypeIcon } from "@/components/shared/StatusGlyphs";
import { avatarTextColor } from "@/components/shared/avatar-text";
import { useUIStore, type BoardGroupBy } from "@/stores/ui.store";
import { activeBoardFilterCount } from "./board-dnd";
import { useBoardFilters } from "./use-board-filters";
import { cn } from "@/lib/utils";

const TYPES = ["EPIC", "STORY", "TASK", "BUG", "SUBTASK"] as const;
const PRIORITIES = ["URGENT", "HIGH", "MEDIUM", "LOW"] as const;
const GROUPS: { value: BoardGroupBy; label: string }[] = [
  { value: "none", label: "None" },
  { value: "assignee", label: "Assignee" },
  { value: "epic", label: "Epic" },
];

type Person = { id: string; displayName: string; avatarColor: string };

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "h-8 px-2.5 rounded-lg text-sm whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
        on ? "bg-primary/10 text-primary font-medium" : "text-foreground/75 hover:text-foreground hover:bg-foreground/[0.05]"
      )}
    >
      {children}
    </button>
  );
}

export function BoardToolbar({
  currentUserId,
  people,
  onlineIds,
  labels,
  epics,
  right,
}: {
  currentUserId: string;
  /** Active people who can be filtered by (faces). */
  people: Person[];
  onlineIds: ReadonlySet<string>;
  labels: { id: string; name: string; color: string }[];
  /** Epics on this board, for the Epic filter. */
  epics: { id: string; title: string }[];
  /** Progress and presence, on the right. */
  right?: React.ReactNode;
}) {
  const query = useUIStore((s) => s.boardQuery);
  const setQuery = useUIStore((s) => s.setBoardQuery);
  const assigneeId = useUIStore((s) => s.filterAssigneeId);
  const setFilter = useUIStore((s) => s.setFilter);
  const priorities = useUIStore((s) => s.boardPriorities);
  const types = useUIStore((s) => s.boardTypes);
  const labelIds = useUIStore((s) => s.boardLabelIds);
  const epicIds = useUIStore((s) => s.boardEpicIds);
  const mine = useUIStore((s) => s.boardMine);
  const recent = useUIStore((s) => s.boardRecent);
  const setBoardFilter = useUIStore((s) => s.setBoardFilter);
  const groupBy = useUIStore((s) => s.boardGroupBy);
  const setGroupBy = useUIStore((s) => s.setBoardGroupBy);
  const clearFilters = useUIStore((s) => s.clearFilters);
  const filters = useBoardFilters(currentUserId);
  const active = activeBoardFilterCount(filters) > 0 || query.trim() !== "";

  const typeOptions: FilterOption[] = TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t], icon: <TypeIcon type={t} size={14} /> }));
  const priorityOptions: FilterOption[] = PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p], icon: <PriorityIcon priority={p} size={14} /> }));
  const labelOptions: FilterOption[] = labels.map((l) => ({
    value: l.id,
    label: l.name,
    icon: <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: l.color }} />,
  }));
  const epicOptions: FilterOption[] = [
    { value: "none", label: "Issues without an epic" },
    ...epics.map((e) => ({ value: e.id, label: e.title, icon: <TypeIcon type="EPIC" size={14} /> })),
  ];

  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
      <div className="relative w-full sm:w-40 sm:mr-1.5">
        <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search board" className="pl-8" aria-label="Search this board" />
      </div>

      {people.length > 0 && (
        <div className="hidden md:flex items-center -space-x-0.5 mr-1.5" role="group" aria-label="Show one person's issues">
          {people.slice(0, 7).map((u) => {
            const on = assigneeId === u.id;
            const dimmed = assigneeId !== "all" && !on;
            return (
              <button
                key={u.id}
                onClick={() => setFilter("filterAssigneeId", on ? "all" : u.id)}
                aria-pressed={on}
                title={on ? `Showing ${u.displayName}'s issues. Click to show everyone's` : `Only ${u.displayName}'s issues`}
                className={cn(
                  "relative w-8 h-8 rounded-full flex items-center justify-center text-2xs font-semibold ring-2 ring-background transition-[opacity,transform,box-shadow] hover:-translate-y-0.5 hover:z-10 focus-visible:outline-none focus-visible:z-10 focus-visible:shadow-focus",
                  on && "z-10 shadow-[0_0_0_2px_hsl(var(--background)),0_0_0_4px_hsl(var(--primary))]",
                  dimmed && "opacity-40 hover:opacity-90"
                )}
                style={{ background: u.avatarColor, color: avatarTextColor(u.avatarColor) }}
              >
                {u.displayName.split(" ").slice(0, 2).map((w) => w[0]).join("").toUpperCase()}
                {onlineIds.has(u.id) && <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-background" />}
              </button>
            );
          })}
        </div>
      )}

      <Toggle on={mine} onClick={() => setBoardFilter({ boardMine: !mine })}>
        Only my issues
      </Toggle>
      <Toggle on={recent} onClick={() => setBoardFilter({ boardRecent: !recent })}>
        Recently updated
      </Toggle>
      <MultiFilter label="Type" options={typeOptions} selected={types} onChange={(v) => setBoardFilter({ boardTypes: v })} />
      <MultiFilter label="Priority" options={priorityOptions} selected={priorities} onChange={(v) => setBoardFilter({ boardPriorities: v })} />
      {labelOptions.length > 0 && (
        <MultiFilter label="Label" options={labelOptions} selected={labelIds} onChange={(v) => setBoardFilter({ boardLabelIds: v })} searchable />
      )}
      {epics.length > 0 && (
        <MultiFilter label="Epic" options={epicOptions} selected={epicIds} onChange={(v) => setBoardFilter({ boardEpicIds: v })} searchable />
      )}
      {active && (
        <button
          type="button"
          onClick={clearFilters}
          className="h-8 px-2 rounded-lg flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground hover:bg-foreground/[0.05] transition-colors"
        >
          <X size={13} /> Clear filters
        </button>
      )}

      <div className="ml-auto flex items-center gap-4">
        <Menu
          label="Group by"
          trigger={(p) => (
            <button
              {...p}
              className={cn(
                "h-8 px-2.5 rounded-lg text-sm flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                groupBy !== "none" ? "bg-primary/10 text-primary font-medium" : "text-foreground/75 hover:text-foreground hover:bg-foreground/[0.05]"
              )}
            >
              <Rows3 size={14} />
              Group by{groupBy !== "none" && `: ${GROUPS.find((g) => g.value === groupBy)!.label}`}
            </button>
          )}
        >
          <MenuLabel>Group issues into rows</MenuLabel>
          {GROUPS.map((g) => (
            <MenuItem key={g.value} type="radio" checked={groupBy === g.value} onSelect={() => setGroupBy(g.value)} icon={groupBy === g.value ? <Check size={14} /> : <span className="w-3.5" />}>
              {g.label}
            </MenuItem>
          ))}
        </Menu>
        {right}
      </div>
    </div>
  );
}
