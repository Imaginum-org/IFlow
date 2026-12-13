"use client";

/**
 * Bulk edit for the selected issues (W3): status, assignee, priority, labels, and on Scrum
 * boards sprint and story points. The server checks every issue (bulkEditIssues); issues
 * mirrored from Page Tracker keep their status, assignee and priority and are reported back.
 */
import { useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { toast } from "sonner";
import { Button, Input, Menu, MenuItem, MenuLabel, MenuSeparator, Popover } from "@/components/ui";
import { PriorityIcon, PRIORITY_LABEL } from "@/components/shared/StatusGlyphs";
import { bulkEditIssues, type BulkChange } from "@/server/actions/bulk.actions";
import type { FilterOption } from "./FilterBar";

type Opt = FilterOption;

function BulkMenu({ label, children, disabled }: { label: string; children: React.ReactNode; disabled?: boolean }) {
  return (
    <Menu
      label={label}
      align="start"
      className="w-60 max-h-80 overflow-y-auto"
      trigger={(p) => (
        <Button {...p} size="sm" disabled={disabled}>
          {label}
          <ChevronDown size={13} className="opacity-70" />
        </Button>
      )}
    >
      {children}
    </Menu>
  );
}

export function BulkBar({
  selectedIds,
  onClear,
  onDone,
  status,
  people,
  labels,
  sprints,
}: {
  selectedIds: string[];
  onClear: () => void;
  /** After a change: refresh the list. */
  onDone: () => void;
  /** Columns of one board ("column") or meanings across boards ("status"). */
  status: { key: "status" | "column"; options: Opt[] };
  people: Opt[];
  labels: Opt[];
  /** Scrum boards: Backlog plus open sprints (value "" = backlog). */
  sprints?: Opt[];
}) {
  const [busy, setBusy] = useState(false);
  const [points, setPoints] = useState("");
  const n = selectedIds.length;

  const run = async (change: BulkChange, what: string) => {
    setBusy(true);
    const res = await bulkEditIssues({ ticketIds: selectedIds, change });
    setBusy(false);
    if (!res.success) {
      toast.error(res.error);
      return;
    }
    const { updated, skipped } = res.data;
    const msg = updated === 0 ? "Nothing to change" : `${what} on ${updated} issue${updated === 1 ? "" : "s"}`;
    if (skipped.length) {
      const reasons = [...new Set(skipped.map((s) => s.reason))].join("; ");
      toast.warning(msg, { description: `Skipped ${skipped.map((s) => s.key).slice(0, 8).join(", ")}${skipped.length > 8 ? "…" : ""}: ${reasons}` });
    } else {
      toast.success(msg);
    }
    onDone();
  };

  return (
    <div
      role="toolbar"
      aria-label="Bulk edit"
      className="sticky bottom-3 z-20 mx-auto mt-3 w-fit max-w-[calc(100%-1.5rem)] flex flex-wrap items-center gap-2 rounded-xl border border-surface-border bg-surface-elevated px-3 py-2 shadow-lg"
    >
      <span className="text-sm font-medium text-foreground tabular-nums pr-1" aria-live="polite">
        {n} selected
      </span>
      <BulkMenu label="Status" disabled={busy}>
        {status.options.map((o) => (
          <MenuItem
            key={o.value}
            icon={o.icon}
            onSelect={() =>
              run(status.key === "column" ? { field: "column", columnId: o.value } : { field: "status", category: o.value as never }, `Moved to ${o.label}`)
            }
          >
            {o.label}
          </MenuItem>
        ))}
      </BulkMenu>
      <BulkMenu label="Assignee" disabled={busy}>
        <MenuItem onSelect={() => run({ field: "assignee", userId: null }, "Unassigned")}>Unassigned</MenuItem>
        <MenuSeparator />
        {people.map((o) => (
          <MenuItem key={o.value} icon={o.icon} onSelect={() => run({ field: "assignee", userId: o.value }, `Assigned to ${o.label}`)}>
            {o.label}
          </MenuItem>
        ))}
      </BulkMenu>
      <BulkMenu label="Priority" disabled={busy}>
        {(["URGENT", "HIGH", "MEDIUM", "LOW"] as const).map((p) => (
          <MenuItem key={p} icon={<PriorityIcon priority={p} size={13} />} onSelect={() => run({ field: "priority", priority: p }, `Set ${PRIORITY_LABEL[p]} priority`)}>
            {PRIORITY_LABEL[p]}
          </MenuItem>
        ))}
      </BulkMenu>
      {labels.length > 0 && (
        <BulkMenu label="Labels" disabled={busy}>
          <MenuLabel>Add</MenuLabel>
          {labels.map((o) => (
            <MenuItem key={`a${o.value}`} icon={o.icon} onSelect={() => run({ field: "addLabel", labelId: o.value }, `Added ${o.label}`)}>
              {o.label}
            </MenuItem>
          ))}
          <MenuSeparator />
          <MenuLabel>Remove</MenuLabel>
          {labels.map((o) => (
            <MenuItem key={`r${o.value}`} icon={o.icon} onSelect={() => run({ field: "removeLabel", labelId: o.value }, `Removed ${o.label}`)}>
              {o.label}
            </MenuItem>
          ))}
        </BulkMenu>
      )}
      {sprints && (
        <BulkMenu label="Sprint" disabled={busy}>
          {sprints.map((o) => (
            <MenuItem key={o.value || "backlog"} onSelect={() => run({ field: "sprint", sprintId: o.value || null }, `Moved to ${o.label}`)}>
              {o.label}
            </MenuItem>
          ))}
        </BulkMenu>
      )}
      <Popover
        label="Set story points"
        align="start"
        className="w-56 p-2"
        trigger={(p) => (
          <Button {...p} size="sm" disabled={busy}>
            Points
            <ChevronDown size={13} className="opacity-70" />
          </Button>
        )}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const raw = points.trim();
            const v = raw === "" ? null : Number(raw);
            if (v !== null && (!Number.isInteger(v) || v < 0 || v > 1000)) {
              toast.error("Story points are a whole number from 0 to 1000");
              return;
            }
            run({ field: "points", points: v }, v === null ? "Cleared the estimate" : `Set ${v} point${v === 1 ? "" : "s"}`);
          }}
          className="space-y-2"
        >
          <label htmlFor="bulk-points" className="block text-xs text-muted-foreground">
            Story points (leave empty to clear)
          </label>
          <div className="flex gap-1.5">
            <Input id="bulk-points" type="number" min={0} max={1000} step={1} value={points} onChange={(e) => setPoints(e.target.value)} className="h-8" />
            <Button size="sm" variant="primary" type="submit" loading={busy}>
              Set
            </Button>
          </div>
        </form>
      </Popover>
      <button
        type="button"
        onClick={onClear}
        className="h-8 w-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover"
        aria-label="Clear selection"
        title="Clear selection"
      >
        <X size={15} />
      </button>
    </div>
  );
}
