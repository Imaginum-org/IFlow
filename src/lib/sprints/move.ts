/**
 * Moving issues between the backlog and sprints (W4), shared by the sprint actions and bulk
 * edit. Server-only: callers have already checked access.
 */
import type { Prisma } from "@prisma/client";
import type { Tx } from "@/lib/prisma";
import { logActivity } from "@/lib/activity";
import { recordSprintChanges, sprintSide } from "./record";

export type PlanRow = {
  id: string;
  boardId: string;
  parentId: string | null;
  type: string;
  sprintId: string | null;
  storyPoints: number | null;
  column: { category: string };
  sprint: { name: string } | null;
};
export const planSelect = {
  id: true,
  boardId: true,
  parentId: true,
  type: true,
  sprintId: true,
  storyPoints: true,
  column: { select: { category: true } },
  sprint: { select: { name: true } },
} satisfies Prisma.TicketSelect;

/**
 * Moves issues (and their sub-tasks) into a sprint or the backlog, inside `tx`. The caller has
 * checked access and that `sprint` (if any) is an open sprint of `boardId`. Returns how many
 * issues changed. Shared with bulk edit.
 */
export async function moveToSprintInTx(
  tx: Tx,
  rows: readonly PlanRow[],
  sprint: { id: string; name: string } | null,
  actorId: string,
): Promise<number> {
  const target = sprint?.id ?? null;
  const parents = rows.filter((r) => r.type !== "SUBTASK" && r.type !== "EPIC" && r.sprintId !== target);
  if (!parents.length) return 0;
  const children = await tx.ticket.findMany({
    where: { parentId: { in: parents.map((p) => p.id) }, type: "SUBTASK", sprintId: { not: target } },
    select: planSelect,
  });
  const all = [...parents, ...children];
  await tx.ticket.updateMany({ where: { id: { in: all.map((r) => r.id) } }, data: { sprintId: target } });
  await recordSprintChanges(
    tx,
    all.map((r) => ({
      ticketId: r.id,
      before: sprintSide(r, r.column.category),
      after: sprintSide({ ...r, sprintId: target }, r.column.category),
    })),
    actorId,
  );
  for (const r of parents) {
    await logActivity(tx, {
      ticketId: r.id,
      userId: actorId,
      action: "SPRINT_CHANGED",
      fromValue: r.sprint?.name ?? "Backlog",
      toValue: sprint?.name ?? "Backlog",
    });
  }
  return parents.length;
}

