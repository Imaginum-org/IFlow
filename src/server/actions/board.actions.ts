"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revalidateBoardsCache } from "@/lib/cached";
import {
  createBoardSchema,
  createColumnSchema,
  deleteColumnSchema,
  isId,
  reorderColumnSchema,
  updateBoardSchema,
  updateColumnSchema,
} from "@/lib/validators";
import { Prisma, type Board, type Column, type ColumnCategory } from "@prisma/client";
import { Role } from "@prisma/client";
import { DEFAULT_COLUMNS, guessColumnCategory } from "@/lib/columns";
import { assertBoardAccess, assertCanManageBoard, BoardAccessError, viewerOf } from "@/lib/authz/boards";
import { DEFAULT_SWEEP_TIME_ZONE, pickSweepColumns, selectOverdueTickets, SWEEP_LIMIT, sweptToday } from "@/lib/board/overdue";
import { decodeCursor } from "@/lib/board/cursor";
import { boardTicketScope, columnTicketPage, type BoardTicket } from "@/lib/board/tickets";
import { log, logId } from "@/lib/log";
import { recordSprintChanges, sprintSide } from "@/lib/sprints/record";
import { audit } from "@/lib/audit";
import { peopleForNewBoard } from "@/lib/default-access-db";

type Result<T> = { success: true; data: T } | { success: false; error: string };


function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function createBoard(input: {
  projectId: string;
  name: string;
  /** Optional; empty = picked from the name. */
  key?: string;
  department: "DEV" | "DESIGN" | "MARKETING" | "GENERAL";
  description?: string;
  memberIds?: string[];
}): Promise<Result<Board>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    if (session.user.role !== Role.ADMIN && session.user.role !== Role.MANAGER) {
      return { success: false, error: "Admin or Manager only" };
    }

    const parsed = createBoardSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { projectId, name, department, description, memberIds = [] } = parsed.data;
    const key = parsed.data.key || undefined;
    if (key) {
      const clash = await keyInUse(key, null);
      if (clash) return { success: false, error: clash };
    }

    // Ensure unique slug
    let slug = slugify(name);
    // Slugs are unique per organization; the scoped client only searches this one.
    const existing = await prisma.board.findFirst({ where: { slug }, select: { id: true } });
    if (existing) slug = `${slug}-${Date.now()}`;

    // Who can open the new board (board access is enforced on the server):
    //  - people picked in the dialog, plus the creator (so a Manager never locks themselves out);
    //  - nobody picked = the company's default board access (Admin → Default board access), the
    //    same rule new members get when they join, plus the creator.
    // Admins always see every board. Stale ids are ignored.
    const validMembers =
      memberIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: Array.from(new Set([...memberIds, session.user.id])) } },
            select: { id: true },
          })
        : [
            ...(await peopleForNewBoard(prisma, session.user.orgId, department)).filter((u) => u.id !== session.user.id),
            { id: session.user.id },
          ];

    const board = await prisma.board.create({
      data: {
        name,
        slug,
        projectId,
        department,
        description,
        // Empty = the database picks one from the name (trigger board_key, M1 migration).
        ...(key ? { key } : {}),
        columns: {
          create: DEFAULT_COLUMNS.map((c) => ({ ...c })),
        },
        members: {
          connect: validMembers.map((u) => ({ id: u.id })),
        },
      },
    });

    await audit({ actorId: session.user.id, action: "board.created", targetType: "Board", targetId: board.id, meta: { name: board.name, key: board.key } });
    await revalidateBoardsCache();
    return { success: true, data: board };
  } catch (error) {
    if (isUniqueViolation(error)) return { success: false, error: "Another board already uses that key" };
    log.error("board.create_failed", { error, projectId: logId(input?.projectId) });
    return { success: false, error: "Failed to create board" };
  }
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/**
 * Why `key` can't be used by board `selfId` (null = a new board), or null when it can.
 * Keys other boards have now or had before are both taken: old links like OLD-12 keep
 * opening the board that issued them.
 */
async function keyInUse(key: string, selfId: string | null): Promise<string | null> {
  const other = await prisma.board.findFirst({
    where: { OR: [{ key }, { previousKeys: { has: key } }], ...(selfId ? { id: { not: selfId } } : {}) },
    select: { name: true, key: true },
  });
  if (!other) return null;
  return other.key === key
    ? `${other.name} already uses the key ${key}`
    : `${other.name} used the key ${key} before, and its old links still open there. Pick another key.`;
}

/**
 * Rename a board or change its key (Admins, or Managers who can open it). Issues keep
 * their numbers: DEV-12 becomes WEB-12, and DEV-12 still opens it (`previousKeys`).
 */
export async function updateBoard(input: {
  boardId: string;
  name: string;
  key: string;
  description?: string;
  type?: "KANBAN" | "SCRUM";
  sprintLengthDays?: number;
  githubMoveOnMerge?: boolean;
}): Promise<Result<Board>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const parsed = updateBoardSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { boardId, name, key, description, type, sprintLengthDays, githubMoveOnMerge } = parsed.data;
    await assertCanManageBoard(viewerOf(session.user), boardId);

    const current = await prisma.board.findUnique({ where: { id: boardId }, select: { name: true, key: true, previousKeys: true, type: true } });
    if (!current) return { success: false, error: "Board not found" };
    // A running sprint would vanish from view on a Kanban board: finish it first (as Jira asks).
    if (type === "KANBAN" && current.type === "SCRUM" && (await prisma.sprint.count({ where: { boardId, state: "ACTIVE" } })) > 0) {
      return { success: false, error: "Complete the active sprint before switching this board to Kanban" };
    }
    let previousKeys = current.previousKeys;
    if (key !== current.key) {
      const clash = await keyInUse(key, boardId);
      if (clash) return { success: false, error: clash };
      // Going back to a key this board had before takes it off the old-keys list.
      previousKeys = [...previousKeys.filter((k) => k !== key && k !== current.key), current.key];
    }

    const board = await prisma.board.update({
      where: { id: boardId },
      data: {
        name,
        key,
        previousKeys,
        ...(description !== undefined ? { description: description || null } : {}),
        ...(type !== undefined ? { type } : {}),
        ...(sprintLengthDays !== undefined ? { sprintLengthDays } : {}),
        ...(githubMoveOnMerge !== undefined ? { githubMoveOnMerge } : {}),
      },
    });
    if (current.name !== name || current.key !== key || (type !== undefined && current.type !== type)) {
      await audit({
        actorId: session.user.id,
        action: "board.settings_changed",
        targetType: "Board",
        targetId: boardId,
        meta: {
          name,
          ...(current.name !== name ? { nameFrom: current.name } : {}),
          ...(current.key !== key ? { keyFrom: current.key, keyTo: key } : {}),
          ...(type !== undefined && current.type !== type ? { typeTo: type } : {}),
        },
      });
    }
    await revalidateBoardsCache();
    return { success: true, data: board };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    if (isUniqueViolation(error)) return { success: false, error: "Another board already uses that key" };
    log.error("board.update_failed", { error, boardId: logId(input?.boardId) });
    return { success: false, error: "Failed to update board" };
  }
}

/** Most columns a board can have; more than this stops being a board anyone can read. */
const MAX_COLUMNS = 15;

export async function createColumn(input: {
  boardId: string;
  name: string;
  wipLimit?: number;
  category?: ColumnCategory;
}): Promise<Result<Column>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };

    const parsed = createColumnSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { boardId, wipLimit } = parsed.data;
    const name = parsed.data.name.trim();
    if (!name) return { success: false, error: "Column name is required" };
    const category = parsed.data.category ?? guessColumnCategory(name);
    await assertCanManageBoard(viewerOf(session.user), boardId);

    // Under the board's column lock (as reorderColumn), so two adds never share an order.
    const column = await prisma.$transaction(async (tx) => {
      await tx.column.updateMany({ where: { boardId }, data: { order: { increment: 0 } } });
      const agg = await tx.column.aggregate({ where: { boardId }, _count: { id: true }, _max: { order: true } });
      if (agg._count.id >= MAX_COLUMNS) return null;
      return tx.column.create({ data: { boardId, name, order: (agg._max.order ?? -1) + 1, wipLimit, category } });
    });
    if (!column) return { success: false, error: `A board can have at most ${MAX_COLUMNS} columns` };

    return { success: true, data: column };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("column.create_failed", { error, boardId: logId(input?.boardId) });
    return { success: false, error: "Failed to create column" };
  }
}

/** Rename a column, change what it counts as (e.g. "Shipped" = Done) or its WIP limit. */
export async function updateColumn(input: {
  columnId: string;
  name: string;
  category: ColumnCategory;
  wipLimit: number | null;
}): Promise<Result<Column>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const parsed = updateColumnSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { columnId, name, category, wipLimit } = parsed.data;

    const existing = await prisma.column.findUnique({ where: { id: columnId }, select: { boardId: true, category: true } });
    if (!existing) return { success: false, error: "Column not found" };
    // Admins, or Managers who can open the board.
    await assertCanManageBoard(viewerOf(session.user), existing.boardId);
    // Reports and "my open tasks" need somewhere for finished work to go.
    if (existing.category === "DONE" && category !== "DONE") {
      const otherDone = await prisma.column.count({ where: { boardId: existing.boardId, category: "DONE", id: { not: columnId } } });
      if (otherDone === 0) return { success: false, error: "Each board needs at least one column that counts as Done" };
    }
    const column = await prisma.$transaction(async (tx) => {
      const updated = await tx.column.update({ where: { id: columnId }, data: { name, category, wipLimit } });
      // Issues of a running sprint here became done (or not done): the burndown hears about it.
      if ((category === "DONE") !== (existing.category === "DONE")) {
        const inSprint = await tx.ticket.findMany({
          where: { columnId, sprint: { state: "ACTIVE" } },
          select: { id: true, sprintId: true, storyPoints: true, type: true },
        });
        await recordSprintChanges(
          tx,
          inSprint.map((t) => ({ ticketId: t.id, before: sprintSide(t, existing.category), after: sprintSide(t, category) })),
          session.user.id,
        );
      }
      // Keep completion dates (used by reports) in step with what the column now means.
      if (category === "DONE" && existing.category !== "DONE") {
        await tx.ticket.updateMany({ where: { columnId, completedAt: null }, data: { completedAt: new Date() } });
      } else if (category !== "DONE" && existing.category === "DONE") {
        await tx.ticket.updateMany({ where: { columnId }, data: { completedAt: null } });
      }
      return updated;
    });
    return { success: true, data: column };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: hiddenAs(error, "Column not found") };
    log.error("column.update_failed", { error, columnId: logId(input?.columnId) });
    return { success: false, error: "Failed to update column" };
  }
}

export async function reorderColumn(input: {
  columnId: string;
  toOrder: number;
}): Promise<Result<void>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };

    const parsed = reorderColumnSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { columnId, toOrder: requested } = parsed.data;

    const found = await prisma.column.findUnique({ where: { id: columnId }, select: { boardId: true } });
    if (!found) return { success: false, error: "Column not found" };
    const boardId = found.boardId;
    await assertCanManageBoard(viewerOf(session.user), boardId);

    // One transaction (QA-12 / BE-22): the shift and the move land together or
    // not at all. The no-op update first row-locks every column of the board,
    // so two reorders on the same board run one after the other and each sees
    // the other's result instead of interleaving into duplicate orders.
    await prisma.$transaction(async (tx) => {
      await tx.column.updateMany({ where: { boardId }, data: { order: { increment: 0 } } });
      const column = await tx.column.findUnique({ where: { id: columnId }, select: { order: true, boardId: true } });
      if (!column || column.boardId !== boardId) return;
      const max = await tx.column.aggregate({ where: { boardId }, _max: { order: true } });
      const toOrder = Math.min(requested, max._max.order ?? 0);
      const fromOrder = column.order;

      // Shift other columns to make room
      if (fromOrder < toOrder) {
        await tx.column.updateMany({
          where: { boardId, order: { gt: fromOrder, lte: toOrder }, id: { not: columnId } },
          data: { order: { decrement: 1 } },
        });
      } else if (fromOrder > toOrder) {
        await tx.column.updateMany({
          where: { boardId, order: { gte: toOrder, lt: fromOrder }, id: { not: columnId } },
          data: { order: { increment: 1 } },
        });
      }
      if (fromOrder !== toOrder) {
        await tx.column.update({ where: { id: columnId }, data: { order: toOrder } });
      }
    });

    return { success: true, data: undefined };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: hiddenAs(error, "Column not found") };
    log.error("column.reorder_failed", { error, columnId: logId(input?.columnId) });
    return { success: false, error: "Failed to reorder column" };
  }
}

/** A board-level refusal, worded for a column: "Board not found" would confirm nothing new. */
function hiddenAs(error: BoardAccessError, notFound: string): string {
  return error.message === "Board not found" ? notFound : error.message;
}

/**
 * Deletes a column. Its issues move to `moveToColumnId` (another column of the same board),
 * appended in their order, each with a MOVED entry. A board keeps at least one column and
 * one Done column. Page Tracker issues may only move to a column that counts the same, as
 * the tracker reads the category.
 */
export async function deleteColumn(input: { columnId: string; moveToColumnId?: string }): Promise<Result<{ moved: number }>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const parsed = deleteColumnSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { columnId, moveToColumnId } = parsed.data;

    const found = await prisma.column.findUnique({ where: { id: columnId }, select: { boardId: true } });
    if (!found) return { success: false, error: "Column not found" };
    const boardId = found.boardId;
    await assertCanManageBoard(viewerOf(session.user), boardId);

    const outcome = await prisma.$transaction(
      async (tx): Promise<{ error: string } | { moved: number }> => {
        // Lock the board's columns (as reorderColumn) so nothing reorders or deletes alongside.
        await tx.column.updateMany({ where: { boardId }, data: { order: { increment: 0 } } });
        const columns = await tx.column.findMany({ where: { boardId }, select: { id: true, name: true, order: true, category: true } });
        const column = columns.find((c) => c.id === columnId);
        if (!column) return { error: "Column not found" };
        if (columns.length <= 1) return { error: "A board needs at least one column" };
        if (column.category === "DONE" && !columns.some((c) => c.id !== columnId && c.category === "DONE")) {
          return { error: "Each board needs at least one column that counts as Done" };
        }

        const tickets = await tx.ticket.findMany({
          where: { boardId, columnId },
          orderBy: [{ order: "asc" }, { id: "asc" }],
          select: { id: true, workItem: { select: { id: true } }, sprintId: true, storyPoints: true, type: true },
        });
        let moved = 0;
        if (tickets.length > 0) {
          const target = columns.find((c) => c.id === moveToColumnId && c.id !== columnId);
          if (!target) return { error: "Pick a column of this board to move its issues to" };
          if (tickets.some((t) => t.workItem) && target.category !== column.category) {
            return { error: "This column holds Page Tracker issues. Move them to a column that counts the same way." };
          }
          const now = new Date();
          const max = await tx.ticket.aggregate({ where: { columnId: target.id }, _max: { order: true } });
          let order = (max._max.order ?? -1) + 1;
          for (const t of tickets) {
            await tx.ticket.update({
              where: { id: t.id },
              data: {
                columnId: target.id,
                order: order++,
                lastActivityAt: now,
                // Reports read completedAt: keep it in step with what the new column means.
                ...(target.category === "DONE" && column.category !== "DONE" ? { completedAt: now } : {}),
                ...(target.category !== "DONE" ? { completedAt: null } : {}),
              },
            });
          }
          await recordSprintChanges(
            tx,
            tickets.map((t) => ({ ticketId: t.id, before: sprintSide(t, column.category), after: sprintSide(t, target.category) })),
            session.user.id,
          );
          await tx.activityLog.createMany({
            data: tickets.map((t) => ({
              ticketId: t.id,
              userId: session.user.id,
              action: "MOVED" as const,
              fromValue: column.name,
              toValue: `${target.name} (column "${column.name}" was deleted)`,
            })),
          });
          moved = tickets.length;
        }

        await tx.column.delete({ where: { id: columnId } });
        await tx.column.updateMany({ where: { boardId, order: { gt: column.order } }, data: { order: { decrement: 1 } } });
        return { moved };
      },
      { timeout: 20_000 },
    );
    if ("error" in outcome) return { success: false, error: outcome.error };
    return { success: true, data: outcome };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: hiddenAs(error, "Column not found") };
    log.error("column.delete_failed", { error, columnId: logId(input?.columnId) });
    return { success: false, error: "Failed to delete column" };
  }
}

export async function deleteBoard(boardId: string): Promise<Result<void>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    if (session.user.role !== Role.ADMIN) {
      return { success: false, error: "Admin only" };
    }
    if (!isId(boardId)) return { success: false, error: "Board not found" };
    const gone = await prisma.board.findUnique({ where: { id: boardId }, select: { name: true, key: true, _count: { select: { tickets: true } } } });
    if (!gone) return { success: false, error: "Board not found" };

    await prisma.$transaction([
      // Ticket.board / Ticket.column have no DB-level cascade
      prisma.ticket.deleteMany({ where: { boardId } }),
      prisma.board.delete({ where: { id: boardId } }),
    ]);

    await audit({ actorId: session.user.id, action: "board.deleted", targetType: "Board", targetId: boardId, meta: { name: gone.name, key: gone.key, issues: gone._count.tickets } });
    await revalidateBoardsCache();
    return { success: true, data: undefined };
  } catch (error) {
    log.error("board.delete_failed", { error, boardId: logId(boardId) });
    return { success: false, error: "Failed to delete board" };
  }
}

/**
 * Cheap board fingerprint for live updates: ticket count + latest change
 * timestamp + column shape. Any create/move/edit/delete/assign/comment or
 * column change alters it, so polling clients can detect teammate changes
 * with a tiny query instead of refetching the whole board.
 */
export async function getBoardFingerprint(boardId: string): Promise<Result<string>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    if (!isId(boardId)) return { success: false, error: "Board not found" };
    await assertBoardAccess(viewerOf(session.user), boardId);

    // Two aggregate queries (was four): count + latest change + latest activity in one pass (QA-10).
    const [ticketAgg, columnAgg, sprintAgg, board] = await Promise.all([
      prisma.ticket.aggregate({ where: { boardId }, _count: { id: true }, _max: { updatedAt: true, lastActivityAt: true } }),
      prisma.column.aggregate({ where: { boardId }, _count: { id: true }, _max: { order: true } }),
      // Starting or completing a sprint changes what a Scrum board shows (W4).
      prisma.sprint.aggregate({ where: { boardId }, _count: { id: true }, _max: { updatedAt: true } }),
      prisma.board.findUnique({ where: { id: boardId }, select: { type: true, sprintLengthDays: true } }),
    ]);

    const fingerprint = [
      ticketAgg._count.id,
      ticketAgg._max.updatedAt?.toISOString() ?? "none",
      ticketAgg._max.lastActivityAt?.toISOString() ?? "none",
      columnAgg._count.id,
      columnAgg._max.order ?? -1,
      sprintAgg._count.id,
      sprintAgg._max.updatedAt?.toISOString() ?? "none",
      board?.type ?? "",
      board?.sprintLengthDays ?? "",
    ].join("|");

    return { success: true, data: fingerprint };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("board.fingerprint_failed", { error, boardId: logId(boardId) });
    return { success: false, error: "Failed to check board updates" };
  }
}

/**
 * Overdue sweep (BE-02): moves this board's To-do-category tickets whose due
 * date has passed (in the company's time zone) to its Backlog-category column.
 * Page Tracker tickets are skipped (the tracker workflow owns their column).
 * Every move is logged as a MOVED activity by the person who triggered it.
 * The board page calls it on open, but it does the work at most once per company day per
 * board (`Board.lastSweptAt`, M1); safe to call repeatedly or from two browsers at once
 * (only one claims the day, and a ticket that already moved is not moved or logged again).
 */
export async function sweepOverdueTickets(input: { boardId: string }): Promise<{ success: true; moved: number } | { success: false; error: string }> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const boardId = input?.boardId;
    if (!isId(boardId)) return { success: false, error: "Board not found" };
    await assertBoardAccess(viewerOf(session.user), boardId);

    const columns = await prisma.column.findMany({
      where: { boardId },
      select: { id: true, name: true, category: true, order: true },
    });
    const { fromIds, to } = pickSweepColumns(columns);
    if (!to) return { success: true, moved: 0 };

    const now = new Date();
    const [org, board] = await Promise.all([
      prisma.organization.findFirst({ select: { timezone: true } }),
      prisma.board.findUnique({ where: { id: boardId }, select: { lastSweptAt: true } }),
    ]);
    const timeZone = org?.timezone || DEFAULT_SWEEP_TIME_ZONE;
    if (!board || sweptToday(board.lastSweptAt, now, timeZone)) return { success: true, moved: 0 };
    // Claim today's sweep: only the request that changes lastSweptAt from the value read goes on.
    const claimed = await prisma.board.updateMany({ where: { id: boardId, lastSweptAt: board.lastSweptAt }, data: { lastSweptAt: now } });
    if (claimed.count === 0) return { success: true, moved: 0 };

    // Coarse pre-filter (due before tomorrow in UTC); the exact day test runs in selectOverdueTickets.
    const candidates = await prisma.ticket.findMany({
      where: { boardId, columnId: { in: fromIds }, dueDate: { not: null, lt: new Date(now.getTime() + 24 * 60 * 60 * 1000) } },
      select: { id: true, columnId: true, dueDate: true, workItem: { select: { id: true } } },
    });
    const ids = selectOverdueTickets(
      candidates.map((t) => ({ id: t.id, columnId: t.columnId, dueDate: t.dueDate, trackerManaged: !!t.workItem })),
      fromIds,
      now,
      timeZone,
    );
    if (ids.length === 0) return { success: true, moved: 0 };
    if (ids.length >= SWEEP_LIMIT) {
      // A full batch may leave more behind: give the day back so the next open carries on.
      await prisma.board.updateMany({ where: { id: boardId, lastSweptAt: now }, data: { lastSweptAt: board.lastSweptAt } });
    }

    const nameOf = new Map(columns.map((c) => [c.id, c.name]));
    const fromColumn = new Map(candidates.map((t) => [t.id, t.columnId]));
    const backlogName = nameOf.get(to) ?? "Backlog";

    const moved = await prisma.$transaction(
      async (tx) => {
        const maxOrder = await tx.ticket.aggregate({ where: { columnId: to }, _max: { order: true } });
        let order = (maxOrder._max.order ?? -1) + 1;
        const done: string[] = [];
        for (const id of ids) {
          // Conditional: a ticket someone already moved (or another sweep took) is left alone.
          const r = await tx.ticket.updateMany({
            where: { id, boardId, columnId: { in: fromIds }, workItem: { is: null } },
            data: { columnId: to, order, lastActivityAt: now },
          });
          if (r.count === 1) {
            done.push(id);
            order += 1;
          }
        }
        if (done.length > 0) {
          await tx.activityLog.createMany({
            data: done.map((ticketId) => ({
              ticketId,
              userId: session.user.id,
              action: "MOVED" as const,
              fromValue: nameOf.get(fromColumn.get(ticketId) ?? "") ?? "To Do",
              // userId must be someone (not nullable): it is whoever opened the board, so the
              // text says the move was automatic. Feeds render "<name> moved this from X to <this>".
              toValue: `${backlogName} (moved automatically: overdue)`,
            })),
          });
        }
        return done.length;
      },
      { timeout: 20_000 },
    );

    return { success: true, moved };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("board.overdue_sweep_failed", { error, boardId: logId(input?.boardId) });
    return { success: false, error: "Couldn't tidy overdue tickets" };
  }
}

/**
 * Next page of a column's tickets in board order (BE-13): Done columns load
 * 30 at a time. `cursor` is the column's (or the previous page's) nextCursor.
 */
export async function loadMoreColumnTickets(input: {
  columnId: string;
  cursor: string;
}): Promise<Result<{ tickets: BoardTicket[]; nextCursor: string | null }>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    if (!isId(input?.columnId)) return { success: false, error: "Column not found" };
    const cursor = decodeCursor(input?.cursor);
    if (!cursor) return { success: false, error: "Invalid cursor" };

    const column = await prisma.column.findUnique({ where: { id: input.columnId }, select: { boardId: true, board: { select: { type: true } } } });
    if (!column) return { success: false, error: "Column not found" };
    await assertBoardAccess(viewerOf(session.user), column.boardId);

    const page = await columnTicketPage(column.boardId, input.columnId, cursor, undefined, boardTicketScope(column.board));
    return { success: true, data: page };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: "Column not found" };
    log.error("column.load_more_failed", { error, columnId: logId(input?.columnId) });
    return { success: false, error: "Couldn't load more tickets" };
  }
}
