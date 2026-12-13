/**
 * Writes the SprintEvent rows for issue changes (W4). Call inside the transaction that makes
 * the change, with each issue's state before and after; the rules are in ./events.ts.
 */
import type { Tx } from "@/lib/prisma";
import { countsInSprint, sprintDeltas, type SprintSide } from "./events";

/** The fields sprintDeltas needs, from a ticket row and its column's category. */
export function sprintSide(t: { sprintId: string | null; storyPoints: number | null; type: string }, category: string): SprintSide {
  return { sprintId: t.sprintId, points: t.storyPoints, done: category === "DONE", counted: countsInSprint(t.type) };
}

export async function recordSprintChanges(
  tx: Tx,
  changes: readonly { ticketId: string | null; before: SprintSide | null; after: SprintSide | null }[],
  actorId: string | null,
): Promise<void> {
  const ids = new Set<string>();
  for (const c of changes) {
    if (c.before?.sprintId) ids.add(c.before.sprintId);
    if (c.after?.sprintId) ids.add(c.after.sprintId);
  }
  if (ids.size === 0) return;
  const activeIds = new Set(
    (await tx.sprint.findMany({ where: { id: { in: [...ids] }, state: "ACTIVE" }, select: { id: true } })).map((s) => s.id),
  );
  if (activeIds.size === 0) return;
  const rows = changes.flatMap((c) =>
    sprintDeltas(c.before, c.after, (id) => activeIds.has(id)).map((d) => ({
      sprintId: d.sprintId,
      kind: d.kind,
      points: d.points,
      issues: d.issues,
      ticketId: c.ticketId,
      actorId,
    })),
  );
  if (rows.length) await tx.sprintEvent.createMany({ data: rows });
}
