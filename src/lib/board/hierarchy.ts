/**
 * Issue hierarchy (Jira's): Epic › Story / Task / Bug › Sub-task. Pure rules, no database,
 * so they are unit tested here and the server actions only apply them.
 *
 *  - An Epic has no parent.
 *  - A Story, Task or Bug may sit under an Epic (or under nothing).
 *  - A Sub-task always sits under a Story, Task or Bug.
 *  - Parent and child are on the same board. Moving an issue to another board (W5, src/lib/board/move.ts) takes its
 *    sub-tasks along and leaves an epic's issues behind, so this always holds.
 *
 * With these rules a cycle can't happen: an Epic is never a child and a Sub-task never a parent.
 */
import type { TicketType } from "@prisma/client";

/** The types `child` may have as its parent; empty = it never has one. */
export function allowedParentTypes(child: TicketType): readonly TicketType[] {
  switch (child) {
    case "EPIC":
      return [];
    case "SUBTASK":
      return ["STORY", "TASK", "BUG"];
    default:
      return ["EPIC"];
  }
}

/** The types that may sit under `parent`. */
export function allowedChildTypes(parent: TicketType): readonly TicketType[] {
  switch (parent) {
    case "EPIC":
      return ["STORY", "TASK", "BUG"];
    case "SUBTASK":
      return [];
    default:
      return ["SUBTASK"];
  }
}

type Node = { id: string; type: TicketType; boardId: string };

/** Why `parent` can't be the parent of `child`, or null when it can. `parent` null = remove the parent. */
export function parentProblem(child: Node, parent: Node | null): string | null {
  if (!parent) return child.type === "SUBTASK" ? "A sub-task needs a parent issue" : null;
  if (parent.id === child.id) return "An issue can't be its own parent";
  if (parent.boardId !== child.boardId) return "The parent must be on the same board";
  if (!allowedParentTypes(child.type).includes(parent.type)) {
    if (child.type === "EPIC") return "An epic can't have a parent";
    if (child.type === "SUBTASK") return "A sub-task's parent must be a story, task or bug";
    return "Only an epic can be the parent of a story, task or bug";
  }
  return null;
}

/**
 * Can an issue change from `from` to `to`, given its parent's type and its children's types?
 * Returns `{ problem }` when it can't, or `{ clearParent }`: true when the change drops the
 * parent (a sub-task turned into a task leaves its parent; an issue turned into an epic
 * would otherwise have one).
 */
export function typeChange(
  from: TicketType,
  to: TicketType,
  ctx: { parentType: TicketType | null; childTypes: readonly TicketType[] },
): { problem: string } | { clearParent: boolean } {
  if (from === to) return { clearParent: false };
  if (to === "SUBTASK") return { problem: "To make a sub-task, add it from its parent issue" };
  const misfit = ctx.childTypes.filter((t) => !allowedChildTypes(to).includes(t));
  if (misfit.length > 0) {
    const n = misfit.length;
    if (from === "EPIC") return { problem: `This epic has ${n} issue${n === 1 ? "" : "s"} under it. Move them out of the epic first.` };
    return { problem: `This issue has ${n} sub-task${n === 1 ? "" : "s"}, and ${to === "EPIC" ? "an epic" : "that type"} can't have sub-tasks.` };
  }
  if (from === "SUBTASK") return { clearParent: true };
  if (ctx.parentType && !allowedParentTypes(to).includes(ctx.parentType)) {
    return to === "EPIC" ? { problem: "An epic can't sit under another epic. Remove its epic first." } : { clearParent: true };
  }
  return { clearParent: false };
}

/** Done/total of an issue's children, for the progress shown on epics and parents. */
export function childProgress(done: number, total: number): { done: number; total: number; pct: number } {
  const d = Math.max(0, Math.min(done, total));
  return { done: d, total, pct: total > 0 ? Math.round((d / total) * 100) : 0 };
}
