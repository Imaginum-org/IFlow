"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revalidateBoardsCache } from "@/lib/cached";
import {
  createBoardSchema,
  createColumnSchema,
  reorderColumnSchema,
  updateColumnSchema,
} from "@/lib/validators";
import type { Board, Column, ColumnCategory } from "@prisma/client";
import { Role } from "@prisma/client";
import { DEFAULT_COLUMNS, guessColumnCategory } from "@/lib/columns";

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

    // Only connect users that actually exist (ignore stale ids)
    const validMembers =
      memberIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: Array.from(new Set(memberIds)) } },
            select: { id: true },
          })
        : [];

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
    console.error("createBoard error:", error);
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
    console.error("createColumn error:", error);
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
    console.error("updateColumn error:", error);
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

    const { columnId, toOrder } = parsed.data;

    const column = await prisma.column.findUnique({ where: { id: columnId } });
    if (!column) return { success: false, error: "Column not found" };

    const fromOrder = column.order;

    // Shift other columns to make room
    if (fromOrder < toOrder) {
      await prisma.column.updateMany({
        where: {
          boardId: column.boardId,
          order: { gt: fromOrder, lte: toOrder },
          id: { not: columnId },
        },
        data: { order: { decrement: 1 } },
      });
    } else if (fromOrder > toOrder) {
      await prisma.column.updateMany({
        where: {
          boardId: column.boardId,
          order: { gte: toOrder, lt: fromOrder },
          id: { not: columnId },
        },
        data: { order: { increment: 1 } },
      });
    }

    await prisma.column.update({
      where: { id: columnId },
      data: { order: toOrder },
    });

    return { success: true, data: undefined };
  } catch (error) {
    console.error("reorderColumn error:", error);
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

    await prisma.$transaction([
      // Ticket.board / Ticket.column have no DB-level cascade
      prisma.ticket.deleteMany({ where: { boardId } }),
      prisma.board.delete({ where: { id: boardId } }),
    ]);

    await revalidateBoardsCache();
    return { success: true, data: undefined };
  } catch (error) {
    console.error("deleteBoard error:", error);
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

    const [ticketAgg, latestUpdate, latestActivity, columnAgg] = await Promise.all([
      prisma.ticket.aggregate({ where: { boardId }, _count: { id: true } }),
      prisma.ticket.findFirst({
        where: { boardId },
        select: { updatedAt: true },
        orderBy: { updatedAt: "desc" },
      }),
      // Comments only bump lastActivityAt (via activity log), not updatedAt
      prisma.ticket.findFirst({
        where: { boardId },
        select: { lastActivityAt: true },
        orderBy: { lastActivityAt: "desc" },
      }),
      prisma.column.aggregate({ where: { boardId }, _count: { id: true }, _max: { order: true } }),
    ]);

    const fingerprint = [
      ticketAgg._count.id,
      latestUpdate?.updatedAt.toISOString() ?? "none",
      latestActivity?.lastActivityAt.toISOString() ?? "none",
      columnAgg._count.id,
      columnAgg._max.order ?? -1,
    ].join("|");

    return { success: true, data: fingerprint };
  } catch (error) {
    console.error("getBoardFingerprint error:", error);
    return { success: false, error: "Failed to check board updates" };
  }
}
