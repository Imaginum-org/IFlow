"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revalidateBoardsCache } from "@/lib/cached";
import {
  createBoardSchema,
  createColumnSchema,
  isId,
  reorderColumnSchema,
  updateColumnSchema,
} from "@/lib/validators";
import type { Board, Column, ColumnCategory } from "@prisma/client";
import { Role } from "@prisma/client";
import { DEFAULT_COLUMNS, guessColumnCategory } from "@/lib/columns";
import { assertBoardAccess, BoardAccessError, viewerOf } from "@/lib/authz/boards";
import { DEFAULT_SWEEP_TIME_ZONE, pickSweepColumns, selectOverdueTickets } from "@/lib/board/overdue";
import { decodeCursor } from "@/lib/board/cursor";
import { columnTicketPage, type BoardTicket } from "@/lib/board/tickets";
import { log, logId } from "@/lib/log";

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

    // Ensure unique slug
    let slug = slugify(name);
    // Slugs are unique per organization; the scoped client only searches this one.
    const existing = await prisma.board.findFirst({ where: { slug }, select: { id: true } });
    if (existing) slug = `${slug}-${Date.now()}`;

    // Who can open the new board (board access is enforced on the server):
    //  - people picked in the dialog, plus the creator (so a Manager never locks themselves out);
    //  - nobody picked = every active member, the same default new members get when they join.
    // Admins always see every board. Stale ids are ignored.
    const validMembers =
      memberIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: Array.from(new Set([...memberIds, session.user.id])) } },
            select: { id: true },
          })
        : await prisma.user.findMany({ where: { isActive: true }, select: { id: true } });

    const board = await prisma.board.create({
      data: {
        name,
        slug,
        projectId,
        department,
        description,
        columns: {
          create: DEFAULT_COLUMNS.map((c) => ({ ...c })),
        },
        members: {
          connect: validMembers.map((u) => ({ id: u.id })),
        },
      },
    });

    await revalidateBoardsCache();
    return { success: true, data: board };
  } catch (error) {
    log.error("board.create_failed", { error, projectId: logId(input?.projectId) });
    return { success: false, error: "Failed to create board" };
  }
}

export async function createColumn(input: {
  boardId: string;
  name: string;
  wipLimit?: number;
  category?: ColumnCategory;
}): Promise<Result<Column>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    if (session.user.role !== Role.ADMIN) return { success: false, error: "Admin only" };

    const parsed = createColumnSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { boardId, name, wipLimit } = parsed.data;
    const category = parsed.data.category ?? guessColumnCategory(name);

    const board = await prisma.board.findUnique({ where: { id: boardId }, select: { id: true } });
    if (!board) return { success: false, error: "Board not found" };

    const maxOrder = await prisma.column.aggregate({
      where: { boardId },
      _max: { order: true },
    });
    const order = (maxOrder._max.order ?? -1) + 1;

    const column = await prisma.column.create({
      data: { boardId, name, order, wipLimit, category },
    });

    return { success: true, data: column };
  } catch (error) {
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
    if (session.user.role !== Role.ADMIN && session.user.role !== Role.MANAGER) {
      return { success: false, error: "Only admins and managers can change columns" };
    }
    const parsed = updateColumnSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { columnId, name, category, wipLimit } = parsed.data;

    const existing = await prisma.column.findUnique({ where: { id: columnId }, select: { boardId: true, category: true } });
    if (!existing) return { success: false, error: "Column not found" };
    // Managers follow board access lists; admins bypass them.
    await assertBoardAccess(viewerOf(session.user), existing.boardId);
    // Reports and "my open tasks" need somewhere for finished work to go.
    if (existing.category === "DONE" && category !== "DONE") {
      const otherDone = await prisma.column.count({ where: { boardId: existing.boardId, category: "DONE", id: { not: columnId } } });
      if (otherDone === 0) return { success: false, error: "Each board needs at least one column that counts as Done" };
    }
    const column = await prisma.$transaction(async (tx) => {
      const updated = await tx.column.update({ where: { id: columnId }, data: { name, category, wipLimit } });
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
    if (error instanceof BoardAccessError) return { success: false, error: "Column not found" };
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
    if (session.user.role !== Role.ADMIN) return { success: false, error: "Admin only" };

    const parsed = reorderColumnSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { columnId, toOrder: requested } = parsed.data;

    const found = await prisma.column.findUnique({ where: { id: columnId }, select: { boardId: true } });
    if (!found) return { success: false, error: "Column not found" };
    const boardId = found.boardId;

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
    log.error("column.reorder_failed", { error, columnId: logId(input?.columnId) });
    return { success: false, error: "Failed to reorder column" };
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

    await prisma.$transaction([
      // Ticket.board / Ticket.column have no DB-level cascade
      prisma.ticket.deleteMany({ where: { boardId } }),
      prisma.board.delete({ where: { id: boardId } }),
    ]);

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
    const [ticketAgg, columnAgg] = await Promise.all([
      prisma.ticket.aggregate({ where: { boardId }, _count: { id: true }, _max: { updatedAt: true, lastActivityAt: true } }),
      prisma.column.aggregate({ where: { boardId }, _count: { id: true }, _max: { order: true } }),
    ]);

    const fingerprint = [
      ticketAgg._count.id,
      ticketAgg._max.updatedAt?.toISOString() ?? "none",
      ticketAgg._max.lastActivityAt?.toISOString() ?? "none",
      columnAgg._count.id,
      columnAgg._max.order ?? -1,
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
 * The board page calls it once on open; safe to call repeatedly or from two
 * browsers at once (a ticket that already moved is not moved or logged again).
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
    const [org, candidates] = await Promise.all([
      prisma.organization.findFirst({ select: { timezone: true } }),
      // Coarse pre-filter (due before tomorrow in UTC); the exact day test runs in selectOverdueTickets.
      prisma.ticket.findMany({
        where: { boardId, columnId: { in: fromIds }, dueDate: { not: null, lt: new Date(now.getTime() + 24 * 60 * 60 * 1000) } },
        select: { id: true, columnId: true, dueDate: true, workItem: { select: { id: true } } },
      }),
    ]);
    const timeZone = org?.timezone || DEFAULT_SWEEP_TIME_ZONE;
    const ids = selectOverdueTickets(
      candidates.map((t) => ({ id: t.id, columnId: t.columnId, dueDate: t.dueDate, trackerManaged: !!t.workItem })),
      fromIds,
      now,
      timeZone,
    );
    if (ids.length === 0) return { success: true, moved: 0 };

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

    const column = await prisma.column.findUnique({ where: { id: input.columnId }, select: { boardId: true } });
    if (!column) return { success: false, error: "Column not found" };
    await assertBoardAccess(viewerOf(session.user), column.boardId);

    const page = await columnTicketPage(column.boardId, input.columnId, cursor);
    return { success: true, data: page };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: "Column not found" };
    log.error("column.load_more_failed", { error, columnId: logId(input?.columnId) });
    return { success: false, error: "Couldn't load more tickets" };
  }
}
