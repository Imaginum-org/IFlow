"use client";

/**
 * The running sprint above a Scrum board (W4): its name, dates, days left and goal, and
 * "Complete sprint" for board managers. Without one, a pointer to the backlog.
 */
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui";
import { useClock } from "@/components/shared/clock";
import { CompleteSprintDialog } from "./SprintDialogs";

export type ActiveSprint = { id: string; name: string; goal: string | null; startDate: Date | string | null; endDate: Date | string | null };

function fmt(d: Date | string | null, timeZone?: string) {
  return d ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone }).format(new Date(d)) : "";
}

export function daysLeftLabel(end: Date | string | null, now: number | null): string | null {
  if (!end || now === null) return null;
  const endAt = new Date(end);
  const ms = endAt.getTime() - now;
  if (ms < 0) {
    const ago = Math.floor(-ms / 86_400_000);
    return ago === 0 ? "Ended today" : `Ended ${ago} day${ago === 1 ? "" : "s"} ago`;
  }
  if (endAt.toDateString() === new Date(now).toDateString()) return "Ends today";
  const days = Math.ceil(ms / 86_400_000);
  return `${days} day${days === 1 ? "" : "s"} left`;
}

export function SprintStrip({ boardId, sprint, canManage }: { boardId: string; sprint: ActiveSprint | null; canManage: boolean }) {
  const clock = useClock();
  const [completing, setCompleting] = useState(false);
  if (!sprint) {
    return (
      <div className="flex-shrink-0 border-b border-surface-border px-4 sm:px-6 py-2.5 text-sm text-muted-foreground">
        No sprint is running, so the board is empty.{" "}
        <Link href={`/board/${boardId}/backlog`} className="font-medium text-primary hover:underline">
          Plan and start one in the backlog
        </Link>
      </div>
    );
  }
  const left = daysLeftLabel(sprint.endDate, clock?.now ?? null);
  const overdue = left?.startsWith("Ended");
  return (
    <div className="flex-shrink-0 border-b border-surface-border px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="text-sm font-semibold text-foreground">{sprint.name}</span>
      <span className="text-xs text-muted-foreground tabular-nums">
        {fmt(sprint.startDate, clock?.timeZone)} to {fmt(sprint.endDate, clock?.timeZone)}
      </span>
      {left && <span className={`text-xs tabular-nums ${overdue ? "text-amber-600 dark:text-amber-400 font-medium" : "text-muted-foreground"}`}>{left}</span>}
      {sprint.goal && <span className="text-xs text-muted-foreground truncate max-w-[420px]" title={sprint.goal}>Goal: {sprint.goal}</span>}
      {canManage && (
        <Button size="sm" className="ml-auto" onClick={() => setCompleting(true)}>
          Complete sprint
        </Button>
      )}
      {completing && <CompleteSprintDialog sprint={sprint} onClose={() => setCompleting(false)} />}
    </div>
  );
}
