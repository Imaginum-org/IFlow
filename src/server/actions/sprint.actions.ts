"use server";

/**
 * Scrum planning (W4): sprints, story points, and the backlog order.
 *
 * Who may do what (as Jira's default Scrum scheme):
 *   - create, edit, start, complete and delete sprints: board managers (Admin, or a Manager who
 *     can open the board);
 *   - estimate issues, move them between the backlog and sprints, and rank them: anyone who
 *     can open the board.
 * Epics span sprints and sub-tasks follow their parent, so neither is planned on its own.
 * Changes to the running sprint are recorded for its burndown (src/lib/sprints/record.ts).
 */
import { z } from "zod";
import type { Sprint } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma, type Tx } from "@/lib/prisma";
import { logActivity } from "@/lib/activity";
import { assertBoardAccess, assertCanManageBoard, assertTicketAccess, BoardAccessError, viewerOf } from "@/lib/authz/boards";
import { planInsert } from "@/lib/board/ordering";
import { defaultSprintDates, nextSprintName, planSprintCompletion } from "@/lib/sprints/complete";
import { countsInSprint } from "@/lib/sprints/events";
import { recordSprintChanges, sprintSide } from "@/lib/sprints/record";
import { moveToSprintInTx, planSelect } from "@/lib/sprints/move";
import { log, logId } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };

/** Open (future or active) sprints a board can have at once. */
const MAX_OPEN_SPRINTS = 20;
const NOT_SCRUM = "Sprints are for Scrum boards. Switch the board to Scrum in Board settings.";

const id = z.string().cuid();
const sprintName = z.string().trim().min(1, "Give the sprint a name").max(80, "Sprint names are at most 80 characters");
const sprintGoal = z.string().trim().max(500, "Sprint goals are at most 500 characters").optional();
const isoDate = z.string().datetime();

async function session() {
  const s = await auth();
  if (!s?.user?.id) throw new BoardAccessError("Unauthorized");
  return s;
}

/** Locks the board row for the rest of the transaction: starts, completions and re-ranks queue up. */
async function lockBoard(tx: Tx, boardId: string) {
  await tx.board.updateMany({ where: { id: boardId }, data: { sprintLengthDays: { increment: 0 } } });
}

function failure(error: unknown, event: string, ctx: Record<string, unknown>, fallback: string): { success: false; error: string } {
  if (error instanceof BoardAccessError) return { success: false, error: error.message };
  if (error instanceof Error && /already has an active sprint/.test(error.message)) {
    return { success: false, error: "This board already has an active sprint" };
  }
  log.error(event, { error, ...ctx });
  return { success: false, error: fallback };
}

async function scrumBoard(boardId: string) {
  const board = await prisma.board.findUnique({ where: { id: boardId }, select: { id: true, key: true, type: true, sprintLengthDays: true } });
  if (!board) throw new BoardAccessError("Board not found");
  return board;
}

async function sprintOf(sprintId: string) {
  const sprint = await prisma.sprint.findUnique({ where: { id: sprintId } });
  if (!sprint) throw new BoardAccessError("Sprint not found");
  return sprint;
}

// ── Sprints ──────────────────────────────────────────────────────────────────────────────────

export async function createSprint(input: { boardId: string; name?: string; goal?: string }): Promise<Result<Sprint>> {
  try {
    const s = await session();
    const parsed = z.object({ boardId: id, name: sprintName.optional(), goal: sprintGoal }).safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { boardId, goal } = parsed.data;
    await assertCanManageBoard(viewerOf(s.user), boardId);
    const board = await scrumBoard(boardId);
    if (board.type !== "SCRUM") return { success: false, error: NOT_SCRUM };

    const sprint = await prisma.$transaction(async (tx) => {
      await lockBoard(tx, boardId);
      const existing = await tx.sprint.findMany({ where: { boardId }, select: { name: true, state: true } });
      if (existing.filter((x) => x.state !== "CLOSED").length >= MAX_OPEN_SPRINTS) return null;
      return tx.sprint.create({
        data: {
          boardId,
          name: parsed.data.name || nextSprintName(board.key, existing.map((x) => x.name)),
          goal: goal || null,
          createdById: s.user.id,
        },
      });
    });
    if (!sprint) return { success: false, error: `A board can have at most ${MAX_OPEN_SPRINTS} open sprints` };
    return { success: true, data: sprint };
  } catch (error) {
    return failure(error, "sprint.create_failed", { boardId: logId(input?.boardId) }, "Couldn't create the sprint");
  }
}

export async function updateSprint(input: {
  sprintId: string;
  name: string;
  goal?: string;
  startDate?: string | null;
  endDate?: string | null;
}): Promise<Result<Sprint>> {
  try {
    const s = await session();
    const parsed = z
      .object({ sprintId: id, name: sprintName, goal: sprintGoal, startDate: isoDate.nullable().optional(), endDate: isoDate.nullable().optional() })
      .safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const sprint = await sprintOf(parsed.data.sprintId);
    await assertCanManageBoard(viewerOf(s.user), sprint.boardId);
    if (sprint.state === "CLOSED") return { success: false, error: "A completed sprint can't be changed" };
    const start = parsed.data.startDate === undefined ? sprint.startDate : parsed.data.startDate ? new Date(parsed.data.startDate) : null;
    const end = parsed.data.endDate === undefined ? sprint.endDate : parsed.data.endDate ? new Date(parsed.data.endDate) : null;
    if (start && end && end <= start) return { success: false, error: "The end date must be after the start date" };
    if (sprint.state === "ACTIVE" && (!start || !end)) return { success: false, error: "An active sprint needs start and end dates" };
    const updated = await prisma.sprint.update({
      where: { id: sprint.id },
      data: { name: parsed.data.name, goal: parsed.data.goal || null, startDate: start, endDate: end },
    });
    return { success: true, data: updated };
  } catch (error) {
    return failure(error, "sprint.update_failed", { sprintId: logId(input?.sprintId) }, "Couldn't save the sprint");
  }
}

/** Starts a future sprint: snapshots what it commits to (the burndown's starting point). */
export async function startSprint(input: {
  sprintId: string;
  name?: string;
  goal?: string;
  startDate?: string;
  endDate?: string;
}): Promise<Result<Sprint>> {
  try {
    const s = await session();
    const parsed = z
      .object({ sprintId: id, name: sprintName.optional(), goal: sprintGoal, startDate: isoDate.optional(), endDate: isoDate.optional() })
      .safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const sprint = await sprintOf(parsed.data.sprintId);
    await assertCanManageBoard(viewerOf(s.user), sprint.boardId);
    const board = await scrumBoard(sprint.boardId);
    if (board.type !== "SCRUM") return { success: false, error: NOT_SCRUM };

    const defaults = defaultSprintDates(new Date(), board.sprintLengthDays);
    const start = parsed.data.startDate ? new Date(parsed.data.startDate) : defaults.start;
    const end = parsed.data.endDate ? new Date(parsed.data.endDate) : sprint.endDate && sprint.endDate > start ? sprint.endDate : defaults.end;
    if (end <= start) return { success: false, error: "The end date must be after the start date" };

    const outcome = await prisma.$transaction(async (tx): Promise<{ error: string } | { sprint: Sprint }> => {
      await lockBoard(tx, sprint.boardId);
      const current = await tx.sprint.findUnique({ where: { id: sprint.id }, select: { state: true } });
      if (current?.state !== "FUTURE") return { error: "Only a sprint that hasn't started can be started" };
      if (await tx.sprint.count({ where: { boardId: sprint.boardId, state: "ACTIVE" } })) {
        return { error: "This board already has an active sprint. Complete it first." };
      }
      const issues = await tx.ticket.findMany({
        where: { sprintId: sprint.id },
        select: { type: true, storyPoints: true, column: { select: { category: true } } },
      });
      if (!issues.length) return { error: "Add issues to the sprint before starting it" };
      const open = issues.filter((i) => countsInSprint(i.type) && i.column.category !== "DONE");
      const started = await tx.sprint.update({
        where: { id: sprint.id },
        data: {
          state: "ACTIVE",
          name: parsed.data.name ?? undefined,
          ...(parsed.data.goal !== undefined ? { goal: parsed.data.goal || null } : {}),
          startDate: start,
          endDate: end,
          committedIssues: open.length,
          committedPoints: open.reduce((n, i) => n + (i.storyPoints ?? 0), 0),
        },
      });
      await tx.sprintEvent.create({ data: { sprintId: sprint.id, kind: "STARTED", actorId: s.user.id, at: start } });
      return { sprint: started };
    });
    if ("error" in outcome) return { success: false, error: outcome.error };
    return { success: true, data: outcome.sprint };
  } catch (error) {
    return failure(error, "sprint.start_failed", { sprintId: logId(input?.sprintId) }, "Couldn't start the sprint");
  }
}

/**
 * Completes the active sprint. Done issues stay in it (its history); the rest go to the backlog,
 * a future sprint, or a new sprint made for them.
 */
export async function completeSprint(input: {
  sprintId: string;
  moveTo: "backlog" | "new" | string;
}): Promise<Result<{ sprint: Sprint; moved: number; movedTo: { id: string; name: string } | null }>> {
  try {
    const s = await session();
    const parsed = z.object({ sprintId: id, moveTo: z.union([z.literal("backlog"), z.literal("new"), id]) }).safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const sprint = await sprintOf(parsed.data.sprintId);
    await assertCanManageBoard(viewerOf(s.user), sprint.boardId);
    const board = await scrumBoard(sprint.boardId);

    const outcome = await prisma.$transaction(
      async (tx): Promise<{ error: string } | { sprint: Sprint; moved: number; movedTo: { id: string; name: string } | null }> => {
        await lockBoard(tx, sprint.boardId);
        const current = await tx.sprint.findUnique({ where: { id: sprint.id }, select: { state: true } });
        if (current?.state !== "ACTIVE") return { error: "Only the active sprint can be completed" };

        const issues = await tx.ticket.findMany({
          where: { sprintId: sprint.id },
          select: { id: true, parentId: true, type: true, storyPoints: true, column: { select: { category: true } } },
        });
        const plan = planSprintCompletion(
          issues.map((i) => ({ id: i.id, parentId: i.parentId, type: i.type, done: i.column.category === "DONE", points: i.storyPoints })),
        );

        let target: { id: string; name: string } | null = null;
        if (plan.move.length && parsed.data.moveTo === "new") {
          const names = await tx.sprint.findMany({ where: { boardId: sprint.boardId }, select: { name: true } });
          target = await tx.sprint.create({
            data: { boardId: sprint.boardId, name: nextSprintName(board.key, names.map((n) => n.name)), createdById: s.user.id },
            select: { id: true, name: true },
          });
        } else if (plan.move.length && parsed.data.moveTo !== "backlog") {
          target = await tx.sprint.findFirst({
            where: { id: parsed.data.moveTo, boardId: sprint.boardId, state: "FUTURE" },
            select: { id: true, name: true },
          });
          if (!target) return { error: "Pick a future sprint of this board, or the backlog" };
        }

        if (plan.move.length) {
          await tx.ticket.updateMany({ where: { id: { in: plan.move } }, data: { sprintId: target?.id ?? null } });
          await tx.activityLog.createMany({
            data: plan.move.map((ticketId) => ({
              ticketId,
              userId: s.user.id,
              action: "SPRINT_CHANGED" as const,
              fromValue: sprint.name,
              toValue: target ? `${target.name} (${sprint.name} was completed)` : `Backlog (${sprint.name} was completed)`,
            })),
          });
        }
        const closed = await tx.sprint.update({
          where: { id: sprint.id },
          data: { state: "CLOSED", completedAt: new Date(), completedIssues: plan.completedIssues, completedPoints: plan.completedPoints },
        });
        await tx.sprintEvent.create({ data: { sprintId: sprint.id, kind: "COMPLETED", actorId: s.user.id } });
        return { sprint: closed, moved: plan.move.length, movedTo: target };
      },
    );
    if ("error" in outcome) return { success: false, error: outcome.error };
    return { success: true, data: outcome };
  } catch (error) {
    return failure(error, "sprint.complete_failed", { sprintId: logId(input?.sprintId) }, "Couldn't complete the sprint");
  }
}

/** Deletes a sprint that hasn't started; its issues go back to the backlog. */
export async function deleteSprint(input: { sprintId: string }): Promise<Result<{ moved: number }>> {
  try {
    const s = await session();
    const parsed = z.object({ sprintId: id }).safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const sprint = await sprintOf(parsed.data.sprintId);
    await assertCanManageBoard(viewerOf(s.user), sprint.boardId);
    if (sprint.state !== "FUTURE") return { success: false, error: "Only a sprint that hasn't started can be deleted" };
    const moved = await prisma.$transaction(async (tx) => {
      const ids = (await tx.ticket.findMany({ where: { sprintId: sprint.id }, select: { id: true } })).map((t) => t.id);
      if (ids.length) {
        await tx.ticket.updateMany({ where: { id: { in: ids } }, data: { sprintId: null } });
        await tx.activityLog.createMany({
          data: ids.map((ticketId) => ({
            ticketId,
            userId: s.user.id,
            action: "SPRINT_CHANGED" as const,
            fromValue: sprint.name,
            toValue: `Backlog (${sprint.name} was deleted)`,
          })),
        });
      }
      await tx.sprint.delete({ where: { id: sprint.id } });
      return ids.length;
    });
    return { success: true, data: { moved } };
  } catch (error) {
    return failure(error, "sprint.delete_failed", { sprintId: logId(input?.sprintId) }, "Couldn't delete the sprint");
  }
}

// ── Planning issues ──────────────────────────────────────────────────────────────────────────

/** The open sprint `sprintId` of `boardId`, or null for the backlog; throws when it isn't one. */
async function openSprintOf(boardId: string, sprintId: string | null): Promise<{ id: string; name: string } | null> {
  if (!sprintId) return null;
  const sprint = await prisma.sprint.findFirst({ where: { id: sprintId, boardId, state: { not: "CLOSED" } }, select: { id: true, name: true } });
  if (!sprint) throw new BoardAccessError("That sprint isn't open on this board");
  return sprint;
}

/** Sets one issue's sprint (null = backlog). Sub-tasks move with their parent. */
export async function setTicketSprint(input: { ticketId: string; sprintId: string | null }): Promise<Result<{ sprintId: string | null }>> {
  try {
    const s = await session();
    const parsed = z.object({ ticketId: id, sprintId: id.nullable() }).safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { boardId } = await assertTicketAccess(viewerOf(s.user), parsed.data.ticketId);
    await assertBoardAccess(viewerOf(s.user), boardId);
    const row = await prisma.ticket.findUnique({ where: { id: parsed.data.ticketId }, select: planSelect });
    if (!row) return { success: false, error: "Issue not found" };
    if (row.type === "EPIC") return { success: false, error: "Epics span sprints. Plan their stories instead." };
    if (row.type === "SUBTASK") return { success: false, error: "A sub-task is in its parent's sprint" };
    const sprint = await openSprintOf(boardId, parsed.data.sprintId);
    await prisma.$transaction((tx) => moveToSprintInTx(tx, [row], sprint, s.user.id));
    return { success: true, data: { sprintId: sprint?.id ?? null } };
  } catch (error) {
    return failure(error, "sprint.set_ticket_failed", { ticketId: logId(input?.ticketId) }, "Couldn't change the sprint");
  }
}

/** Story points for one issue (0-1000, null = not estimated). */
export async function setStoryPoints(input: { ticketId: string; points: number | null }): Promise<Result<{ storyPoints: number | null }>> {
  try {
    const s = await session();
    const parsed = z
      .object({ ticketId: id, points: z.number().int("Story points are whole numbers").min(0).max(1000, "At most 1000 points").nullable() })
      .safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    await assertTicketAccess(viewerOf(s.user), parsed.data.ticketId);
    const row = await prisma.ticket.findUnique({ where: { id: parsed.data.ticketId }, select: planSelect });
    if (!row) return { success: false, error: "Issue not found" };
    const points = parsed.data.points;
    if (row.storyPoints === points) return { success: true, data: { storyPoints: points } };
    await prisma.$transaction(async (tx) => {
      await tx.ticket.update({ where: { id: row.id }, data: { storyPoints: points } });
      await recordSprintChanges(
        tx,
        [{ ticketId: row.id, before: sprintSide(row, row.column.category), after: sprintSide({ ...row, storyPoints: points }, row.column.category) }],
        s.user.id,
      );
      await logActivity(tx, {
        ticketId: row.id,
        userId: s.user.id,
        action: "ESTIMATE_CHANGED",
        fromValue: row.storyPoints === null ? undefined : String(row.storyPoints),
        toValue: points === null ? undefined : String(points),
      });
    });
    return { success: true, data: { storyPoints: points } };
  } catch (error) {
    return failure(error, "sprint.points_failed", { ticketId: logId(input?.ticketId) }, "Couldn't save the estimate");
  }
}

/**
 * Drag in the backlog: puts the issue between `prevId` and `nextId` (its new neighbours in the
 * list it was dropped in) and into that list's sprint (null = backlog). Neighbours are optional
 * at the ends of a list.
 */
export async function rankIssue(input: {
  ticketId: string;
  sprintId: string | null;
  prevId: string | null;
  nextId: string | null;
}): Promise<Result<{ rank: number }>> {
  try {
    const s = await session();
    const parsed = z.object({ ticketId: id, sprintId: id.nullable(), prevId: id.nullable(), nextId: id.nullable() }).safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { ticketId, prevId, nextId } = parsed.data;
    if (prevId === ticketId || nextId === ticketId) return { success: false, error: "Pick another place for the issue" };
    const { boardId } = await assertTicketAccess(viewerOf(s.user), ticketId);
    await assertBoardAccess(viewerOf(s.user), boardId);
    const sprint = await openSprintOf(boardId, parsed.data.sprintId);

    const rank = await prisma.$transaction(async (tx) => {
      await lockBoard(tx, boardId);
      const [row, ...neighbours] = await Promise.all([
        tx.ticket.findUnique({ where: { id: ticketId }, select: { ...planSelect, rank: true } }),
        prevId ? tx.ticket.findFirst({ where: { id: prevId, boardId }, select: { id: true, rank: true } }) : null,
        nextId ? tx.ticket.findFirst({ where: { id: nextId, boardId }, select: { id: true, rank: true } }) : null,
      ]);
      if (!row) throw new BoardAccessError("Issue not found");
      if (row.type === "SUBTASK") throw new BoardAccessError("A sub-task is ranked with its parent");
      const [prev, next] = neighbours.map((n) => (n ? { id: n.id, order: n.rank } : null));
      const plan = planInsert(prev ?? null, next ?? null);
      if (plan.kind === "shift") {
        await tx.ticket.updateMany({
          where: { boardId, id: { not: ticketId }, OR: [{ rank: { gt: plan.after.order } }, { rank: plan.after.order, id: { gt: plan.after.id } }] },
          data: { rank: { increment: 2 } },
        });
      }
      await tx.ticket.update({ where: { id: ticketId }, data: { rank: plan.order } });
      if (row.type !== "EPIC" && row.sprintId !== (sprint?.id ?? null)) await moveToSprintInTx(tx, [row], sprint, s.user.id);
      return plan.order;
    });
    return { success: true, data: { rank } };
  } catch (error) {
    return failure(error, "sprint.rank_failed", { ticketId: logId(input?.ticketId) }, "Couldn't move the issue");
  }
}

/** What completing the active sprint would do: done vs unfinished, and where the rest can go. */
export async function sprintCompletionPreview(input: { sprintId: string }): Promise<
  Result<{ done: number; open: number; futureSprints: { id: string; name: string }[] }>
> {
  try {
    const s = await session();
    const parsed = z.object({ sprintId: id }).safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const sprint = await sprintOf(parsed.data.sprintId);
    await assertCanManageBoard(viewerOf(s.user), sprint.boardId);
    const [issues, futureSprints] = await Promise.all([
      prisma.ticket.findMany({
        where: { sprintId: sprint.id },
        select: { id: true, parentId: true, type: true, storyPoints: true, column: { select: { category: true } } },
      }),
      prisma.sprint.findMany({ where: { boardId: sprint.boardId, state: "FUTURE" }, orderBy: { createdAt: "asc" }, select: { id: true, name: true } }),
    ]);
    const plan = planSprintCompletion(
      issues.map((i) => ({ id: i.id, parentId: i.parentId, type: i.type, done: i.column.category === "DONE", points: i.storyPoints })),
    );
    const moving = new Set(plan.move);
    const counted = issues.filter((i) => countsInSprint(i.type));
    return {
      success: true,
      data: { done: counted.filter((i) => !moving.has(i.id)).length, open: counted.filter((i) => moving.has(i.id)).length, futureSprints },
    };
  } catch (error) {
    return failure(error, "sprint.preview_failed", { sprintId: logId(input?.sprintId) }, "Couldn't load the sprint");
  }
}
