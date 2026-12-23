"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Ticket, User, Label } from "@prisma/client";
import { Avatar } from "@/components/shared";
import { MessageSquare, Calendar, MoreHorizontal, Loader2, CheckCircle2, Layers, ListTree, GitPullRequest, UserRound, Flag } from "lucide-react";
import Link from "next/link";
import { useUIStore } from "@/stores/ui.store";
import { memo, useRef } from "react";
import { PriorityIcon, PRIORITY_LABEL, TYPE_LABEL, TypeIcon } from "@/components/shared/StatusGlyphs";
import { issueKey } from "@/lib/board/keys";
import { useIsSaving } from "./saving-store";
import { formatShortDate, useClock, type Clock } from "@/components/shared/clock";

type ExtraAssignee = { user: Pick<User, "id" | "displayName" | "avatarColor"> };

type TicketWithRelations = Ticket & {
  assignee: Pick<User, "id" | "displayName" | "avatarColor"> | null;
  extraAssignees?: ExtraAssignee[];
  labels: Pick<Label, "id" | "name" | "color">[];
  _count: { comments: number; children?: number; githubItems?: number };
  /** The epic (or, for a sub-task, its parent). Optional: older payloads don't carry it. */
  parent?: Pick<Ticket, "id" | "number" | "title" | "type"> | null;
  /** Set when this card mirrors a Page Tracker work item. */
  trackerLink?: { workItemId: string; pageId: string; pageName: string; workstream: string } | null;
};

interface TicketCardProps {
  ticket: TicketWithRelations;
  /** The board's key: the card shows DEV-42. */
  boardKey: string;
  isDragging?: boolean;
}

/**
 * Due chip text and colour. Both depend on the clock and the time zone, so they
 * come from useClock() (the server's values while hydrating, the browser's
 * afterwards) instead of Date.now() and the runtime zone, which differ between
 * the server render and hydration.
 */
function getDueDateStyle(dueDate: Date | null, clock: Clock | null): { cls: string; text: string; overdue: boolean } | null {
  if (!dueDate) return null;
  const due = new Date(dueDate);
  if (Number.isNaN(due.getTime())) return null;
  // Outside the app shell's clock provider, hydrate with a neutral UTC chip.
  const text = formatShortDate(due, clock ? clock.timeZone : "UTC");
  const neutral = { cls: "text-muted-foreground", text, overdue: false };
  if (!clock) return neutral;
  const diffMs = due.getTime() - clock.now;
  if (diffMs < 0) return { cls: "text-danger bg-red-500/10 px-1.5", text, overdue: true };
  if (diffMs <= 48 * 3600 * 1000) return { cls: "text-warning bg-amber-500/10 px-1.5", text, overdue: false };
  return neutral;
}

/**
 * Memoised: a drag re-renders the board on every hover change, and only the cards
 * whose ticket object actually changed should re-render. Filtering is done by the
 * column (hidden cards aren't rendered or sortable).
 */
export const TicketCard = memo(function TicketCard({ ticket, boardKey, isDragging = false }: TicketCardProps) {
  const isSaving = useIsSaving(ticket.id);
  const setOpenTicketId = useUIStore((s) => s.setOpenTicketId);
  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging: isSortableDragging,
  } = useSortable({
    id: ticket.id,
    data: { type: "ticket", ticket },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isSortableDragging ? 0.35 : 1,
  };

  const isDone = !!ticket.completedAt;
  const clock = useClock();
  const dueDateStyle = getDueDateStyle(ticket.dueDate, clock);

  // Combined assignees: primary + extra (dedupe)
  const allAssignees: Pick<User, "id" | "displayName" | "avatarColor">[] = [];
  if (ticket.assignee) allAssignees.push(ticket.assignee);
  (ticket.extraAssignees ?? []).forEach((a) => {
    if (!allAssignees.some((x) => x.id === a.user.id)) allAssignees.push(a.user);
  });
  const visibleAssignees = allAssignees.slice(0, 3);
  const extraCount = allAssignees.length - visibleAssignees.length;

  const visibleLabels = ticket.labels.slice(0, 2);
  const hasCounts = (ticket._count.children ?? 0) > 0 || (ticket._count.githubItems ?? 0) > 0 || ticket._count.comments > 0;
  const extraLabelCount = ticket.labels.length - visibleLabels.length;

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      // No framer-motion here: its layout animation drives the same transform dnd-kit
      // sets while sorting, and the two fight each other.
      onPointerDown={(e) => {
        // Must call dnd-kit's own handler: a bare onPointerDown placed after
        // {...listeners} replaces it, and then a drag never starts (QA-21).
        listeners?.onPointerDown?.(e);
        pointerDownPos.current = { x: e.clientX, y: e.clientY };
      }}
      onClick={(e) => {
        // A click still fires after a short mouse drag:
        // ignore presses that actually moved, so dragging never opens the panel.
        const start = pointerDownPos.current;
        pointerDownPos.current = null;
        if (start) {
          const dx = e.clientX - start.x;
          const dy = e.clientY - start.y;
          if (dx * dx + dy * dy > 25) return;
        }
        if (!isDragging) {
          e.stopPropagation();
          setOpenTicketId(ticket.id);
        }
      }}
      className={`shrink-0 cursor-pointer rounded-[10px] select-none relative group transition-[box-shadow,background-color] duration-150 focus-visible:outline-none focus-visible:shadow-focus ${
        ticket.flagged ? "bg-amber-50 dark:bg-amber-500/[0.13]" : "bg-surface-elevated"
      } ${
        isDragging ? "shadow-xl ring-1 ring-primary/40" : "shadow-raised hover:shadow-raised-hover"
      }`}
      style={style}
      // dnd-kit's attributes give role="button", tabIndex and aria-describedby (the
      // keyboard drag instructions). Enter opens the issue; Space picks the card up.
      aria-label={`${issueKey(boardKey, ticket.number)}, ${TYPE_LABEL[ticket.type]}: ${ticket.title}. Press Enter to open, Space to move.`}
      onKeyDown={(e) => {
        // Compose with dnd-kit's KeyboardSensor handler (same rule as onPointerDown).
        listeners?.onKeyDown?.(e);
        // While this card is being moved, Enter drops it (KeyboardSensor); don't also open it.
        if (e.defaultPrevented || isSortableDragging) return;
        if (e.key === "Enter") {
          e.preventDefault();
          setOpenTicketId(ticket.id);
        }
      }}
    >
      <div className="px-3 pt-2.5 pb-2 flex flex-col gap-2">
        {/* Title first, as in Jira; the saving / more mark sits in the corner */}
        <div className="flex items-start gap-2">
          <p
            className={`flex-1 text-[13.5px] font-medium leading-[1.45] ${isDone ? "text-muted-foreground" : "text-foreground"}`}
            style={{ display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}
          >
            {ticket.title}
          </p>
          <span className="-mr-1 mt-0.5 text-muted-foreground/0 group-hover:text-muted-foreground group-focus-visible:text-muted-foreground transition-colors" aria-hidden="true">
            {isSaving ? <Loader2 size={13} className="animate-spin text-muted-foreground" /> : <MoreHorizontal size={14} />}
          </span>
        </div>

        {/* Epic and labels: tinted lozenges, no borders */}
        {((ticket.parent && ticket.parent.type === "EPIC") || visibleLabels.length > 0 || ticket.trackerLink || hasCounts) && (
          <div className="flex flex-wrap items-center gap-1">
            {ticket.parent && ticket.parent.type === "EPIC" && (
              <span
                className="inline-flex items-center gap-1 max-w-full h-5 px-1.5 rounded bg-violet-500/[0.12] text-2xs font-semibold text-violet-700 dark:text-violet-300"
                title={`Epic ${issueKey(boardKey, ticket.parent.number)}: ${ticket.parent.title}`}
              >
                <span className="truncate max-w-[180px]">{ticket.parent.title}</span>
              </span>
            )}
            {visibleLabels.map((label) => (
              <span key={label.id} className="h-5 inline-flex items-center gap-1 px-1.5 rounded-md text-2xs font-medium text-foreground/85 max-w-[120px]" style={{ background: `color-mix(in srgb, ${label.color} 15%, transparent)` }}>
                <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: label.color }} />
                <span className="truncate">{label.name}</span>
              </span>
            ))}
            {extraLabelCount > 0 && <span className="text-2xs text-muted-foreground">+{extraLabelCount}</span>}
            {ticket.trackerLink && (
              <Link
                href={`/page-tracker/${ticket.trackerLink.pageId}?item=${ticket.trackerLink.workItemId}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 max-w-full h-5 px-1.5 rounded bg-foreground/[0.05] text-2xs text-muted-foreground hover:text-foreground transition-colors"
                title="Open in Page Tracker"
              >
                <Layers size={11} className="shrink-0" />
                <span className="truncate max-w-[160px]">
                  {ticket.trackerLink.pageName} › {ticket.trackerLink.workstream.charAt(0) + ticket.trackerLink.workstream.slice(1).toLowerCase()}
                </span>
              </Link>
            )}
            {hasCounts && (
              <span className="ml-auto flex items-center gap-2 pl-1">
                {(ticket._count.children ?? 0) > 0 && (
                  <span
                    className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums"
                    title={ticket.type === "EPIC" ? `${ticket._count.children} issues in this epic` : `${ticket._count.children} sub-tasks`}
                  >
                    <ListTree size={12} />
                    {ticket._count.children}
                  </span>
                )}
                {(ticket._count.githubItems ?? 0) > 0 && (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums" title={`${ticket._count.githubItems} pull request${ticket._count.githubItems === 1 ? "" : "s"} on GitHub`}>
                    <GitPullRequest size={12} />
                    {ticket._count.githubItems}
                  </span>
                )}
                {ticket._count.comments > 0 && (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums" title={`${ticket._count.comments} comment${ticket._count.comments === 1 ? "" : "s"}`}>
                    <MessageSquare size={12} />
                    {ticket._count.comments}
                  </span>
                )}
              </span>
            )}
          </div>
        )}

        {/* Footer: type + key · due ··· counts · points · priority · people */}
        <div className="flex items-center gap-2 min-h-6">
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground tabular-nums min-w-0 whitespace-nowrap">
            <TypeIcon type={ticket.type} size={14} />
            <span className={isDone ? "line-through decoration-muted-foreground/50" : undefined}>{issueKey(boardKey, ticket.number)}</span>
            {ticket.flagged && <Flag size={12} className="text-amber-600 dark:text-amber-400 fill-current shrink-0" aria-label="Flagged" />}
            {isDone && <CheckCircle2 size={13} className="text-emerald-500 shrink-0" aria-label="Done" />}
            {ticket.parent && ticket.type === "SUBTASK" && (
              <span className="font-normal text-tertiary truncate" title={`Sub-task of ${issueKey(boardKey, ticket.parent.number)}: ${ticket.parent.title}`}>
                in {issueKey(boardKey, ticket.parent.number)}
              </span>
            )}
          </span>
          {dueDateStyle && (
            <span
              className={`h-5 shrink-0 inline-flex items-center gap-1 rounded text-2xs font-medium whitespace-nowrap tabular-nums ${dueDateStyle.cls}`}
              title={dueDateStyle.overdue ? "Overdue" : "Due date"}
            >
              <Calendar size={11} />
              {dueDateStyle.text}
            </span>
          )}

          <div className="flex items-center gap-2 flex-shrink-0 ml-auto pl-1">
            {typeof ticket.storyPoints === "number" && (
              <span
                className="min-w-[20px] h-[18px] px-1.5 rounded-full bg-foreground/[0.07] text-2xs font-semibold text-foreground/80 tabular-nums flex items-center justify-center"
                title={`${ticket.storyPoints} story point${ticket.storyPoints === 1 ? "" : "s"}`}
              >
                {ticket.storyPoints}
              </span>
            )}
            <span className="inline-flex items-center justify-center" title={`Priority: ${PRIORITY_LABEL[ticket.priority]}`}>
              <PriorityIcon priority={ticket.priority} size={14} />
            </span>
            {visibleAssignees.length > 0 ? (
              <span className="flex -space-x-1">
                {visibleAssignees.map((u) => (
                  <Avatar key={u.id} displayName={u.displayName} avatarColor={u.avatarColor} size="sm" className="ring-2 ring-surface-elevated" />
                ))}
                {extraCount > 0 && (
                  <span className="w-6 h-6 rounded-full bg-surface-hover text-2xs font-medium text-muted-foreground flex items-center justify-center ring-2 ring-surface-elevated">
                    +{extraCount}
                  </span>
                )}
              </span>
            ) : (
              <span
                className="w-6 h-6 rounded-full border border-dashed border-foreground/25 text-tertiary flex items-center justify-center"
                title="Unassigned"
              >
                <UserRound size={12} />
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
