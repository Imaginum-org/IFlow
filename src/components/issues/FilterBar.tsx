"use client";

/**
 * The list view's filters (W3). Everything lives in the address (src/lib/issues/filters.ts), so
 * a filtered view can be shared, bookmarked, reloaded or saved. Changing a filter replaces the
 * URL and the server page re-renders with the new results.
 */
import { useEffect, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { Input, Popover } from "@/components/ui";
import { activeFilterCount, parseFilters, serializeFilters, type IssueFilters } from "@/lib/issues/filters";

export type FilterOption = { value: string; label: string; icon?: React.ReactNode; hint?: string };

/** Reads the filters from the address and writes changes back to it. */
export function useUrlFilters() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);
  const query = useMemo(() => serializeFilters(filters), [filters]);
  const replace = (next: IssueFilters | string) => {
    const qs = typeof next === "string" ? serializeFilters(parseFilters(new URLSearchParams(next))) : serializeFilters(next);
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };
  const set = (patch: Partial<IssueFilters>) => replace({ ...filters, ...patch });
  return { filters, query, set, replace, pending };
}

/** A filter dropdown with checkboxes (list view, board toolbar). */
export function MultiFilter({
  label,
  options,
  selected,
  onChange,
  searchable,
}: {
  label: string;
  options: FilterOption[];
  selected: string[];
  onChange: (values: string[]) => void;
  searchable?: boolean;
}) {
  const [q, setQ] = useState("");
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase())) : options;
  const names = selected.map((v) => options.find((o) => o.value === v)?.label).filter(Boolean);
  const toggle = (v: string) => onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  return (
    <Popover
      label={`Filter by ${label.toLowerCase()}`}
      align="start"
      className="w-64 p-1.5 max-h-80 overflow-y-auto"
      trigger={(p) => (
        <button
          {...p}
          className={`h-8 px-2.5 rounded-lg text-sm flex items-center gap-1.5 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
            selected.length
              ? "bg-primary/10 text-primary font-medium"
              : "text-foreground/75 hover:text-foreground hover:bg-foreground/[0.05]"
          }`}
        >
          {label}
          {selected.length > 0 && (
            <span className="max-w-[140px] truncate">: {names.length === 1 ? names[0] : `${selected.length} selected`}</span>
          )}
          <ChevronDown size={13} className="opacity-70" />
        </button>
      )}
    >
      {searchable && options.length > 8 && (
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Find ${label.toLowerCase()}…`} className="mb-1.5 h-8" aria-label={`Find ${label.toLowerCase()}`} autoFocus />
      )}
      <ul role="group" aria-label={label}>
        {shown.map((o) => {
          const on = selected.includes(o.value);
          return (
            <li key={o.value}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle(o.value)}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-sm text-left text-foreground hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none"
              >
                <span className={`w-4 h-4 rounded border flex items-center justify-center flex-shrink-0 ${on ? "bg-primary border-primary text-white" : "border-surface-border"}`}>
                  {on && <Check size={11} strokeWidth={3} />}
                </span>
                {o.icon}
                <span className="truncate flex-1">{o.label}</span>
                {o.hint && <span className="text-2xs text-muted-foreground">{o.hint}</span>}
              </button>
            </li>
          );
        })}
        {shown.length === 0 && <li className="px-2 py-2 text-sm text-muted-foreground">Nothing matches</li>}
      </ul>
      {selected.length > 0 && (
        <button type="button" onClick={() => onChange([])} className="mt-1 w-full px-2 py-1.5 rounded-md text-sm text-left text-muted-foreground hover:text-foreground hover:bg-surface-hover">
          Clear {label.toLowerCase()}
        </button>
      )}
    </Popover>
  );
}

const DUE: FilterOption[] = [
  { value: "overdue", label: "Overdue" },
  { value: "week", label: "Due in the next 7 days" },
  { value: "none", label: "No due date" },
];

export function FilterBar({
  options,
  children,
}: {
  options: {
    assignee: FilterOption[];
    /** Columns of one board ("column"), or column meanings across boards ("status"). */
    status: { key: "status" | "column"; options: FilterOption[] };
    type: FilterOption[];
    priority: FilterOption[];
    label: FilterOption[];
    sprint?: FilterOption[];
    board?: FilterOption[];
  };
  /** Saved filters, export and other actions, on the right. */
  children?: React.ReactNode;
}) {
  const { filters, set, replace, pending } = useUrlFilters();
  const [q, setQ] = useState(filters.q);
  // Typing filters after a pause; the address (and so the back button) isn't flooded.
  useEffect(() => setQ(filters.q), [filters.q]);
  useEffect(() => {
    if (q.trim() === filters.q) return;
    const t = setTimeout(() => set({ q: q.trim() }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  const count = activeFilterCount(filters);
  const statusKey = options.status.key;

  return (
    <div className="flex flex-wrap items-center gap-2" aria-busy={pending}>
      <div className="relative w-full sm:w-56">
        <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search or DEV-42" className="pl-8" aria-label="Search issues" />
      </div>
      {options.board && <MultiFilter label="Board" options={options.board} selected={filters.board} onChange={(board) => set({ board })} searchable />}
      <MultiFilter label="Assignee" options={options.assignee} selected={filters.assignee} onChange={(assignee) => set({ assignee })} searchable />
      <MultiFilter
        label="Status"
        options={options.status.options}
        selected={statusKey === "column" ? filters.column : filters.status}
        onChange={(v) => set(statusKey === "column" ? { column: v } : { status: v as IssueFilters["status"] })}
      />
      <MultiFilter label="Type" options={options.type} selected={filters.type} onChange={(type) => set({ type: type as IssueFilters["type"] })} />
      <MultiFilter label="Priority" options={options.priority} selected={filters.priority} onChange={(priority) => set({ priority: priority as IssueFilters["priority"] })} />
      {options.label.length > 0 && <MultiFilter label="Label" options={options.label} selected={filters.label} onChange={(label) => set({ label })} searchable />}
      {options.sprint && <MultiFilter label="Sprint" options={options.sprint} selected={filters.sprint} onChange={(sprint) => set({ sprint })} />}
      <MultiFilter
        label="Due"
        options={DUE}
        selected={filters.due ? [filters.due] : []}
        onChange={(v) => set({ due: (v.filter((x) => x !== filters.due)[0] ?? null) as IssueFilters["due"] })}
      />
      {count > 0 && (
        <button
          onClick={() => replace({ ...parseFilters(new URLSearchParams()), sort: filters.sort, dir: filters.dir })}
          className="h-8 px-2 rounded-lg flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
        >
          <X size={13} /> Clear filters
        </button>
      )}
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </div>
  );
}
