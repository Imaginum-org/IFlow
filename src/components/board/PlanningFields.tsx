"use client";

/**
 * Story points and sprint in the issue panel (W4). Points are on every issue; the sprint picker
 * shows on Scrum boards for stories, tasks and bugs (epics span sprints, sub-tasks follow their
 * parent, as in Jira).
 */
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { setStoryPoints, setTicketSprint } from "@/server/actions/sprint.actions";

export type PanelSprint = { id: string; name: string; state: string };

const fieldClass =
  "w-full appearance-none h-8 px-2 rounded-md text-sm text-foreground bg-transparent hover:bg-surface-hover border border-transparent hover:border-surface-border outline-none transition-colors focus-visible:border-primary/60";

function Row({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-2">
      <label htmlFor={htmlFor} className="text-xs text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

export function PlanningFields({
  ticketId,
  type,
  points: initialPoints,
  sprint: initialSprint,
  scrum,
  sprints,
  canPlan,
  onChanged,
}: {
  ticketId: string;
  type: string;
  points: number | null;
  sprint: PanelSprint | null;
  /** The issue's board is a Scrum board. */
  scrum: boolean;
  /** The board's open sprints. */
  sprints: PanelSprint[];
  /** The viewer can open the board (planning needs it). */
  canPlan: boolean;
  onChanged?: () => void;
}) {
  const [points, setPoints] = useState(initialPoints === null ? "" : String(initialPoints));
  const [saved, setSaved] = useState(initialPoints);
  const [sprintId, setSprintId] = useState(initialSprint?.id ?? "");

  const savePoints = async () => {
    const raw = points.trim();
    const next = raw === "" ? null : Number(raw);
    if (next !== null && (!Number.isInteger(next) || next < 0 || next > 1000)) {
      toast.error("Story points are a whole number from 0 to 1000");
      setPoints(saved === null ? "" : String(saved));
      return;
    }
    if (next === saved) return;
    const res = await setStoryPoints({ ticketId, points: next });
    if (!res.success) {
      toast.error(res.error);
      setPoints(saved === null ? "" : String(saved));
      return;
    }
    setSaved(next);
    onChanged?.();
  };

  const changeSprint = async (value: string) => {
    const before = sprintId;
    setSprintId(value);
    const res = await setTicketSprint({ ticketId, sprintId: value || null });
    if (!res.success) {
      toast.error(res.error);
      setSprintId(before);
      return;
    }
    onChanged?.();
  };

  // Active sprint first, then future ones; a closed sprint the issue is still in shows too.
  const options = [...sprints].sort((a, b) => (a.state === "ACTIVE" ? -1 : b.state === "ACTIVE" ? 1 : 0));
  if (initialSprint && !options.some((s) => s.id === initialSprint.id)) options.push(initialSprint);
  const plannable = type !== "EPIC" && type !== "SUBTASK";

  return (
    <>
      <Row label="Points" htmlFor={`points-${ticketId}`}>
        <input
          id={`points-${ticketId}`}
          type="number"
          inputMode="numeric"
          min={0}
          max={1000}
          step={1}
          value={points}
          placeholder="None"
          onChange={(e) => setPoints(e.target.value)}
          onBlur={savePoints}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setPoints(saved === null ? "" : String(saved));
          }}
          className={`${fieldClass} tabular-nums placeholder:text-muted-foreground`}
          aria-label="Story points"
        />
      </Row>
      {scrum && (
        <Row label="Sprint" htmlFor={`sprint-${ticketId}`}>
          {plannable && canPlan ? (
            <span className="relative flex items-center">
              <select
                id={`sprint-${ticketId}`}
                value={sprintId}
                onChange={(e) => changeSprint(e.target.value)}
                className={`${fieldClass} pr-7 cursor-pointer`}
                aria-label="Sprint"
              >
                <option value="" style={{ background: "hsl(var(--surface-elevated))" }}>
                  Backlog
                </option>
                {options.map((s) => (
                  <option key={s.id} value={s.id} disabled={s.state === "CLOSED"} style={{ background: "hsl(var(--surface-elevated))" }}>
                    {s.name}
                    {s.state === "ACTIVE" ? " (active)" : s.state === "CLOSED" ? " (completed)" : ""}
                  </option>
                ))}
              </select>
              <ChevronDown size={13} className="absolute right-2 pointer-events-none text-muted-foreground" />
            </span>
          ) : (
            <span id={`sprint-${ticketId}`} className="h-8 px-2 flex items-center text-sm text-muted-foreground truncate">
              {initialSprint?.name ?? "Backlog"}
              {type === "SUBTASK" ? " (with its parent)" : type === "EPIC" ? " (epics span sprints)" : ""}
            </span>
          )}
        </Row>
      )}
    </>
  );
}
