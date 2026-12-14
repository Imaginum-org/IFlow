/**
 * Moving an issue to another board (W5), as pure rules: what moves with it, what it leaves
 * behind, and which column it lands in. The server action (src/server/actions/move-issue.actions.ts)
 * applies the plan; the database gives the moved issues their new numbers and keeps their old
 * keys working (trigger ticket_board_move, TicketKeyAlias).
 *
 * The rules follow Jira's "Move issue":
 *  - A sub-task never moves alone: it stays with its parent, and moves when the parent does.
 *  - An issue's sub-tasks move with it (they keep their parent).
 *  - Parents are on the same board as their children (hierarchy.ts), so a story that moves leaves
 *    its epic, and an epic that moves leaves its issues behind, without an epic.
 *  - Sprints belong to one board, so moved issues go to the new board's backlog.
 *  - A Page Tracker card stays in its project: Page Tracker only shows boards of that project.
 */
import type { ColumnCategory, TicketType } from "@prisma/client";

export type MoveColumn = { id: string; name: string; order: number; category: ColumnCategory };

export type MoveSource = {
  id: string;
  type: TicketType;
  boardId: string;
  projectId: string;
  parentId: string | null;
  sprintId: string | null;
  columnCategory: ColumnCategory;
  /** Managed by Page Tracker (a work item's mirror card). */
  trackerManaged: boolean;
  /** Sub-tasks (for a story, task or bug) or issues in the epic (for an epic). */
  childIds: readonly string[];
};

export type MoveTarget = { id: string; projectId: string; columns: readonly MoveColumn[] };

export type MovePlan = {
  columnId: string;
  /** Sub-tasks moving along. */
  subtaskIds: string[];
  /** Issues of a moved epic that stay behind and leave it. */
  orphanedChildIds: string[];
  /** The issue leaves its epic (the epic stays). */
  leavesParent: boolean;
  /** The issue (and its sub-tasks) leave their sprint. */
  leavesSprint: boolean;
};

/**
 * The column an issue lands in: the one the person picked, else the first column of the same
 * kind (In progress stays in progress), else the board's usual column for new issues.
 */
export function landingColumn(columns: readonly MoveColumn[], category: ColumnCategory, pickedId?: string | null): MoveColumn | null {
  const sorted = [...columns].sort((a, b) => a.order - b.order);
  if (pickedId) return sorted.find((c) => c.id === pickedId) ?? null;
  return (
    sorted.find((c) => c.category === category) ??
    sorted.find((c) => c.category === "TODO") ??
    sorted.find((c) => c.category === "BACKLOG") ??
    sorted.find((c) => c.category !== "DONE") ??
    sorted[0] ??
    null
  );
}

/** The plan, or `{ problem }` saying why this move can't happen. */
export function planBoardMove(src: MoveSource, target: MoveTarget, pickedColumnId?: string | null): MovePlan | { problem: string } {
  if (target.id === src.boardId) return { problem: "The issue is already on that board" };
  if (src.type === "SUBTASK") return { problem: "A sub-task moves with its parent. Move the parent issue instead." };
  if (src.trackerManaged && target.projectId !== src.projectId) {
    return { problem: "This issue is managed in Page Tracker, so it can only move to a board in the same project." };
  }
  const column = landingColumn(target.columns, src.columnCategory, pickedColumnId);
  if (!column) return { problem: pickedColumnId ? "That column isn't on the new board" : "The new board has no columns" };
  const isEpic = src.type === "EPIC";
  return {
    columnId: column.id,
    subtaskIds: isEpic ? [] : [...src.childIds],
    orphanedChildIds: isEpic ? [...src.childIds] : [],
    leavesParent: src.parentId !== null,
    leavesSprint: src.sprintId !== null,
  };
}

/** "Moved DEV-12 to WEB-57", the history line on the issue (from / to values). */
export function boardChangeValues(oldKey: string, oldBoard: string, newKey: string, newBoard: string): { fromValue: string; toValue: string } {
  return { fromValue: `${oldKey} (${oldBoard})`.slice(0, 200), toValue: `${newKey} (${newBoard})`.slice(0, 200) };
}
