"use server";

/**
 * Bulk edit (W3): change status, assignee, priority, labels, sprint or story points of up to
 * 100 issues at once, from a list view.
 *
 *   - All or nothing on access: if any issue isn't one the person can open, nothing changes
 *     (the same answer for a missing id, so ids can't be probed).
 *   - Issues mirrored from Page Tracker keep their status, assignee and priority there: they
 *     are skipped and reported, and the rest go ahead.
 *   - Every changed issue gets its own activity entry, and its watchers hear about status,
 *     assignee and priority changes, as with a single edit. Nothing is posted to chat.
 */
import { after } from "next/server";
import { z } from "zod";
import { ColumnCategory, Priority } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  ASSIGNEE_NO_BOARD_ACCESS_MESSAGE,
  assertBoardAccess,
  BoardAccessError,
  usersWithBoardAccessWhere,
  viewerOf,
} from "@/lib/authz/boards";
import { ticketAccessWhere } from "@/lib/authz/board-policy";
import { issueKey } from "@/lib/board/keys";
import { COLUMN_CATEGORIES } from "@/lib/columns";
import { recordSprintChanges, sprintSide } from "@/lib/sprints/record";
import { moveToSprintInTx, planSelect } from "@/lib/sprints/move";
import { addWatchers, notifyTicket, notifyTicketAssigned } from "@/lib/notify";
import { log } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };

/** The list view's selection limit (also in IssueList). */
const MAX_BULK = 100;

const id = z.string().cuid();
const change = z.discriminatedUnion("field", [
  /** Each issue goes to the first column of its board with this meaning (works across boards). */
  z.object({ field: z.literal("status"), category: z.nativeEnum(ColumnCategory) }),
  /** One board's column (its list view). */
  z.object({ field: z.literal("column"), columnId: id }),
  z.object({ field: z.literal("assignee"), userId: id.nullable() }),
  z.object({ field: z.literal("priority"), priority: z.nativeEnum(Priority) }),
  z.object({ field: z.literal("addLabel"), labelId: id }),
  z.object({ field: z.literal("removeLabel"), labelId: id }),
  z.object({ field: z.literal("sprint"), sprintId: id.nullable() }),
  z.object({ field: z.literal("points"), points: z.number().int().min(0).max(1000).nullable() }),
]);
const bulkSchema = z.object({
  ticketIds: z.array(id).min(1, "Select some issues first").max(MAX_BULK, `Select at most ${MAX_BULK} issues at a time`),
  change,
});

export type BulkChange = z.infer<typeof change>;
export type BulkOutcome = { updated: number; skipped: { key: string; reason: string }[] };

const TRACKER_SKIP = "Edited in Page Tracker";
const PRIORITY_WORD: Record<string, string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High", URGENT: "Urgent" };

export async function bulkEditIssues(input: { ticketIds: string[]; change: BulkChange }): Promise<Result<BulkOutcome>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const parsed = bulkSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const viewer = viewerOf(session.user);
    const actor = { id: session.user.id, name: session.user.displayName ?? session.user.username ?? "Someone" };
    const ids = [...new Set(parsed.data.ticketIds)];
    const c = parsed.data.change;

    const rows = await prisma.ticket.findMany({
      where: { AND: [{ id: { in: ids } }, ticketAccessWhere(viewer)] },
      select: {
        ...planSelect,
        rank: true,
        number: true,
        title: true,
        priority: true,
        assigneeId: true,
        columnId: true,
        board: { select: { key: true, type: true } },
        column: { select: { category: true, name: true } },
        assignee: { select: { displayName: true } },
        workItem: { select: { id: true } },
      },
    });
    if (rows.length !== ids.length) return { success: false, error: "Some of these issues aren't available to you. Reload and try again." };

    const keyOf = (r: (typeof rows)[number]) => issueKey(r.board.key, r.number);
    const skipped: BulkOutcome["skipped"] = [];
    const skip = (r: (typeof rows)[number], reason: string) => skipped.push({ key: keyOf(r), reason });
    const now = new Date();
    /** Watchers to tell after the transaction: [ticketId, summary, skip]. */
    const notices: [string, (key: string) => string, string[]][] = [];
    let updated = 0;

    // Fields Page Tracker owns.
    const editable = c.field === "status" || c.field === "column" || c.field === "assignee" || c.field === "priority"
      ? rows.filter((r) => (r.workItem ? (skip(r, TRACKER_SKIP), false) : true))
      : rows;

    switch (c.field) {
      case "status":
      case "column": {
        const boardIds = [...new Set(editable.map((r) => r.boardId))];
        const columns = await prisma.column.findMany({
          where: { boardId: { in: boardIds } },
          orderBy: [{ order: "asc" }, { id: "asc" }],
          select: { id: true, boardId: true, name: true, category: true },
        });
        let target: (r: (typeof rows)[number]) => (typeof columns)[number] | undefined;
        if (c.field === "column") {
          const col = await prisma.column.findUnique({ where: { id: c.columnId }, select: { id: true, boardId: true, name: true, category: true } });
          if (!col) return { success: false, error: "That column no longer exists" };
          await assertBoardAccess(viewer, col.boardId);
          if (editable.some((r) => r.boardId !== col.boardId)) return { success: false, error: "Pick issues from this board only" };
          target = () => col;
        } else {
          target = (r) => columns.find((x) => x.boardId === r.boardId && x.category === c.category);
        }
        const moves = editable.flatMap((r) => {
          const to = target(r);
          if (!to) {
            skip(r, `Its board has no ${COLUMN_CATEGORIES.find((x) => c.field === "status" && x.value === c.category)?.label ?? "such"} column`);
            return [];
          }
          return to.id === r.columnId ? [] : [{ r, to }];
        });
        await prisma.$transaction(
          async (tx) => {
            const nextOrder = new Map<string, number>();
            for (const { r, to } of moves) {
              if (!nextOrder.has(to.id)) {
                const max = await tx.ticket.aggregate({ where: { columnId: to.id }, _max: { order: true } });
                nextOrder.set(to.id, (max._max.order ?? -1) + 1);
              }
              const order = nextOrder.get(to.id)!;
              nextOrder.set(to.id, order + 1);
              const isDone = to.category === "DONE";
              const wasDone = r.column.category === "DONE";
              await tx.ticket.update({
                where: { id: r.id },
                data: {
                  columnId: to.id,
                  order,
                  lastActivityAt: now,
                  ...(isDone && !wasDone ? { completedAt: now } : {}),
                  ...(!isDone && wasDone ? { completedAt: null } : {}),
                },
              });
            }
            await tx.activityLog.createMany({
              data: moves.map(({ r, to }) => ({ ticketId: r.id, userId: actor.id, action: "MOVED" as const, fromValue: r.column.name, toValue: to.name })),
            });
            await recordSprintChanges(
              tx,
              moves.map(({ r, to }) => ({ ticketId: r.id, before: sprintSide(r, r.column.category), after: sprintSide(r, to.category) })),
              actor.id,
            );
          },
          { timeout: 30_000 },
        );
        for (const { r, to } of moves) notices.push([r.id, (key) => `moved ${key} to ${to.name}`, []]);
        updated = moves.length;
        break;
      }

      case "assignee": {
        const userId = c.userId;
        let name: string | null = null;
        if (userId) {
          const user = await prisma.user.findUnique({ where: { id: userId }, select: { displayName: true, isActive: true } });
          if (!user?.isActive) return { success: false, error: "That person isn't an active member" };
          name = user.displayName;
          // They must be able to open every board involved (QA-14).
          for (const boardId of new Set(editable.filter((r) => r.assigneeId !== userId).map((r) => r.boardId))) {
            if (!(await prisma.user.count({ where: { id: userId, ...usersWithBoardAccessWhere(boardId) } }))) {
              const r = editable.find((x) => x.boardId === boardId)!;
              return { success: false, error: `${ASSIGNEE_NO_BOARD_ACCESS_MESSAGE} (${r.board.key})` };
            }
          }
        }
        const changing = editable.filter((r) => r.assigneeId !== userId);
        await prisma.$transaction(async (tx) => {
          await tx.ticket.updateMany({ where: { id: { in: changing.map((r) => r.id) } }, data: { assigneeId: userId, lastActivityAt: now } });
          await tx.activityLog.createMany({
            data: changing.map((r) => ({
              ticketId: r.id,
              userId: actor.id,
              action: userId ? ("ASSIGNED" as const) : ("UNASSIGNED" as const),
              fromValue: r.assignee?.displayName,
              toValue: name ?? undefined,
            })),
          });
        });
        for (const r of changing) notices.push([r.id, (key) => (name ? `assigned ${key} to ${name}` : `unassigned ${key}`), userId ? [userId] : []]);
        if (userId && changing.length) {
          after(async () => {
            for (const r of changing) {
              await addWatchers(r.id, [userId]);
              await notifyTicketAssigned({ ticket: { id: r.id, title: r.title }, userIds: [userId], actor });
            }
          });
        }
        updated = changing.length;
        break;
      }

      case "priority": {
        const changing = editable.filter((r) => r.priority !== c.priority);
        await prisma.$transaction(async (tx) => {
          await tx.ticket.updateMany({ where: { id: { in: changing.map((r) => r.id) } }, data: { priority: c.priority, lastActivityAt: now } });
          await tx.activityLog.createMany({
            data: changing.map((r) => ({ ticketId: r.id, userId: actor.id, action: "PRIORITY_CHANGED" as const, fromValue: r.priority, toValue: c.priority })),
          });
        });
        const word = PRIORITY_WORD[c.priority] ?? c.priority;
        for (const r of changing) notices.push([r.id, (key) => `set ${key} to ${word} priority`, []]);
        updated = changing.length;
        break;
      }

      case "addLabel":
      case "removeLabel": {
        const label = await prisma.label.findUnique({ where: { id: c.labelId }, select: { id: true, name: true } });
        if (!label) return { success: false, error: "That label no longer exists" };
        const adding = c.field === "addLabel";
        const has = new Set(
          (await prisma.ticket.findMany({ where: { id: { in: ids }, labels: { some: { id: label.id } } }, select: { id: true } })).map((t) => t.id),
        );
        const changing = rows.filter((r) => has.has(r.id) !== adding);
        await prisma.$transaction(
          async (tx) => {
            for (const r of changing) {
              await tx.ticket.update({
                where: { id: r.id },
                data: { labels: adding ? { connect: { id: label.id } } : { disconnect: { id: label.id } }, lastActivityAt: now },
              });
            }
            await tx.activityLog.createMany({
              data: changing.map((r) => ({
                ticketId: r.id,
                userId: actor.id,
                action: adding ? ("LABEL_ADDED" as const) : ("LABEL_REMOVED" as const),
                ...(adding ? { toValue: label.name } : { fromValue: label.name }),
              })),
            });
          },
          { timeout: 30_000 },
        );
        updated = changing.length;
        break;
      }

      case "sprint": {
        const boardIds = new Set(rows.map((r) => r.boardId));
        if (c.sprintId && boardIds.size > 1) return { success: false, error: "Pick issues from one board to plan them into a sprint" };
        for (const boardId of boardIds) await assertBoardAccess(viewer, boardId);
        let sprint: { id: string; name: string } | null = null;
        if (c.sprintId) {
          sprint = await prisma.sprint.findFirst({
            where: { id: c.sprintId, boardId: [...boardIds][0], state: { not: "CLOSED" } },
            select: { id: true, name: true },
          });
          if (!sprint) return { success: false, error: "That sprint isn't open on this board" };
        }
        const plannable = rows.filter((r) => {
          if (r.type === "EPIC") return skip(r, "Epics span sprints"), false;
          if (r.type === "SUBTASK") return skip(r, "Sub-tasks follow their parent"), false;
          return true;
        });
        updated = await prisma.$transaction((tx) => moveToSprintInTx(tx, plannable, sprint, actor.id), { timeout: 30_000 });
        break;
      }

      case "points": {
        const changing = rows.filter((r) => r.storyPoints !== c.points);
        await prisma.$transaction(async (tx) => {
          await tx.ticket.updateMany({ where: { id: { in: changing.map((r) => r.id) } }, data: { storyPoints: c.points, lastActivityAt: now } });
          await tx.activityLog.createMany({
            data: changing.map((r) => ({
              ticketId: r.id,
              userId: actor.id,
              action: "ESTIMATE_CHANGED" as const,
              fromValue: r.storyPoints === null ? undefined : String(r.storyPoints),
              toValue: c.points === null ? undefined : String(c.points),
            })),
          });
          await recordSprintChanges(
            tx,
            changing.map((r) => ({
              ticketId: r.id,
              before: sprintSide(r, r.column.category),
              after: sprintSide({ ...r, storyPoints: c.points }, r.column.category),
            })),
            actor.id,
          );
        });
        updated = changing.length;
        break;
      }
    }

    // Watchers hear about it after the response, as with single edits (coalesced per issue).
    if (notices.length) {
      after(async () => {
        for (const [ticketId, summary, skipIds] of notices) await notifyTicket({ ticketId, actor, summary, skip: skipIds });
      });
    }
    return { success: true, data: { updated, skipped } };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("bulk.edit_failed", { error, count: Array.isArray(input?.ticketIds) ? input.ticketIds.length : 0, field: input?.change?.field });
    return { success: false, error: "Couldn't update those issues" };
  }
}
