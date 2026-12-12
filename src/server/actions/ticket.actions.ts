"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activity";
import {
  createTicketSchema,
  updateTicketSchema,
  moveTicketSchema,
  assignTicketSchema,
  labelTicketSchema,
  deleteTicketSchema,
  setTicketTypeSchema,
  type STANDALONE_TICKET_TYPES,
} from "@/lib/validators";
import { defaultCreateColumn } from "@/lib/columns";
import { issueKey } from "@/lib/board/keys";
import type { Ticket } from "@prisma/client";
import { Role } from "@prisma/client";
import {
  ActionError,
  TRACKER_MANAGED_MESSAGE,
  applyLinkedMove,
  isTrackerManaged,
} from "@/lib/page-tracker/server";
import {
  ASSIGNEE_NO_BOARD_ACCESS_MESSAGE,
  assertBoardAccess,
  assertTicketAccess,
  BoardAccessError,
  usersWithBoardAccessWhere,
  viewerOf,
} from "@/lib/authz/boards";
import { afterWhere, planInsert, type OrderedRef } from "@/lib/board/ordering";
import { log, logId } from "@/lib/log";
import { notifyTicketAssigned } from "@/lib/notify";

type Result<T> = { success: true; data: T } | { success: false; error: string };

async function getSession() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");
  return session;
}

/**
 * Creates an issue. The quick-add on a column sends only board, column and title; the
 * Create dialog can also send type, description, priority, assignees, labels and due date.
 * Without a column the issue goes to the board's default one (defaultCreateColumn).
 * The database gives it the board's next number (DEV-42), see the M1 migration.
 */
export async function createTicket(input: {
  boardId: string;
  columnId?: string;
  title: string;
  type?: (typeof STANDALONE_TICKET_TYPES)[number];
  description?: string;
  priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  assigneeIds?: string[];
  labelIds?: string[];
  dueDate?: string | null;
}): Promise<Result<Ticket & { key: string }>> {
  try {
    const session = await getSession();
    const parsed = createTicketSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { boardId, title, type, priority, dueDate } = parsed.data;
    const description = parsed.data.description?.trim() || null;
    const assigneeIds = Array.from(new Set(parsed.data.assigneeIds ?? []));
    const labelIds = Array.from(new Set(parsed.data.labelIds ?? []));
    await assertBoardAccess(viewerOf(session.user), boardId);

    const [board, columns] = await Promise.all([
      prisma.board.findUnique({ where: { id: boardId }, select: { department: true, key: true } }),
      prisma.column.findMany({ where: { boardId }, select: { id: true, order: true, category: true } }),
    ]);
    if (!board) return { success: false, error: "Board not found" };
    const targetColumn = parsed.data.columnId ? columns.find((c) => c.id === parsed.data.columnId) : defaultCreateColumn(columns);
    if (!targetColumn) {
      return { success: false, error: parsed.data.columnId ? "Column does not belong to this board" : "This board has no columns yet" };
    }

    if (assigneeIds.length > 0) {
      // Only active people who can open the board can be given the issue (QA-13, QA-14).
      const [active, allowed] = await Promise.all([
        prisma.user.count({ where: { id: { in: assigneeIds }, isActive: true } }),
        prisma.user.count({ where: { id: { in: assigneeIds }, isActive: true, ...usersWithBoardAccessWhere(boardId) } }),
      ]);
      if (active !== assigneeIds.length) return { success: false, error: "One or more people aren't active members" };
      if (allowed !== assigneeIds.length) return { success: false, error: ASSIGNEE_NO_BOARD_ACCESS_MESSAGE };
    }
    if (labelIds.length > 0) {
      const found = await prisma.label.count({ where: { id: { in: labelIds } } });
      if (found !== labelIds.length) return { success: false, error: "One or more labels no longer exist" };
    }

    const maxOrder = await prisma.ticket.aggregate({ where: { columnId: targetColumn.id }, _max: { order: true } });
    const order = (maxOrder._max.order ?? -1) + 1;

    const ticket = await prisma.$transaction(async (tx) => {
      const t = await tx.ticket.create({
        data: {
          boardId,
          columnId: targetColumn.id,
          title,
          type: type ?? "TASK",
          description,
          priority: priority ?? "MEDIUM",
          department: board.department,
          order,
          createdById: session.user.id,
          assigneeId: assigneeIds[0] ?? null,
          ...(dueDate ? { dueDate: new Date(dueDate) } : {}),
          ...(labelIds.length > 0 ? { labels: { connect: labelIds.map((id) => ({ id })) } } : {}),
          // Added straight into a Done column: it counts as completed now, as a move into Done would.
          ...(targetColumn.category === "DONE" && { completedAt: new Date() }),
        },
      });
      if (assigneeIds.length > 0) {
        await tx.ticketAssignee.createMany({ data: assigneeIds.map((userId) => ({ ticketId: t.id, userId })) });
      }

      await tx.activityLog.create({
        data: {
          ticketId: t.id,
          userId: session.user.id,
          action: "CREATED",
        },
      });

      return t;
    });

    if (assigneeIds.length > 0) {
      await notifyTicketAssigned({
        ticket: { id: ticket.id, title: ticket.title },
        userIds: assigneeIds,
        actor: { id: session.user.id, name: session.user.displayName ?? session.user.username ?? "Someone" },
      });
    }

    return { success: true, data: { ...ticket, key: issueKey(board.key, ticket.number) } };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("ticket.create_failed", { error, boardId: logId(input?.boardId), columnId: logId(input?.columnId) });
    return { success: false, error: "Failed to create issue" };
  }
}

/** Changes an issue's type (Task, Bug, Story, Epic). Sub-tasks come with parents in W2. */
export async function setTicketType(input: { ticketId: string; type: (typeof STANDALONE_TICKET_TYPES)[number] }): Promise<Result<Ticket>> {
  try {
    const session = await getSession();
    const parsed = setTicketTypeSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { ticketId, type } = parsed.data;
    await assertTicketAccess(viewerOf(session.user), ticketId);
    if (await isTrackerManaged(ticketId)) return { success: false, error: TRACKER_MANAGED_MESSAGE };

    const current = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { type: true } });
    if (!current) return { success: false, error: "Issue not found" };
    if (current.type === "SUBTASK") return { success: false, error: "A sub-task's type changes with its parent" };
    const ticket = await prisma.$transaction(async (tx) => {
      const updated = await tx.ticket.update({ where: { id: ticketId }, data: { type } });
      if (current.type !== type) {
        await logActivity(tx, { ticketId, userId: session.user.id, action: "TYPE_CHANGED", fromValue: current.type, toValue: type });
      }
      return updated;
    });
    return { success: true, data: ticket };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("ticket.type_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Couldn't change the issue type" };
  }
}

export async function updateTicket(input: {
  ticketId: string;
  changes: {
    title?: string;
    description?: string;
    priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
    dueDate?: string | null;
    department?: "DEV" | "DESIGN" | "MARKETING" | "GENERAL";
  };
}): Promise<Result<Ticket>> {
  try {
    const session = await getSession();
    const parsed = updateTicketSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { ticketId, changes } = parsed.data;
    await assertTicketAccess(viewerOf(session.user), ticketId);

    // Cards mirrored from Page Tracker are edited there (owner-only rules).
    if (Object.keys(changes).length > 0 && (await isTrackerManaged(ticketId))) {
      return { success: false, error: TRACKER_MANAGED_MESSAGE };
    }

    if (Object.keys(changes).length === 0) {
      const current = await prisma.ticket.findUnique({ where: { id: ticketId } });
      if (!current) return { success: false, error: "Ticket not found" };
      return { success: true, data: current };
    }

    const existingTicket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      select: { priority: true, dueDate: true },
    });
    if (!existingTicket) return { success: false, error: "Ticket not found" };

    const ticket = await prisma.$transaction(async (tx) => {
      const updated = await tx.ticket.update({
        where: { id: ticketId },
        data: {
          ...(changes.title !== undefined && { title: changes.title }),
          ...(changes.description !== undefined && { description: changes.description }),
          ...(changes.priority !== undefined && { priority: changes.priority }),
          ...(changes.dueDate !== undefined && {
            dueDate: changes.dueDate ? new Date(changes.dueDate) : null,
          }),
          ...(changes.department !== undefined && { department: changes.department }),
        },
      });

      // Log specific action types per spec
      if (changes.priority !== undefined && changes.priority !== existingTicket.priority) {
        await logActivity(tx, {
          ticketId,
          userId: session.user.id,
          action: "PRIORITY_CHANGED",
          fromValue: existingTicket.priority,
          toValue: changes.priority,
        });
      } else if (changes.dueDate !== undefined) {
        await logActivity(tx, {
          ticketId,
          userId: session.user.id,
          action: "DUE_DATE_CHANGED",
          fromValue: existingTicket.dueDate?.toISOString(),
          toValue: changes.dueDate ?? undefined,
        });
      } else {
        await logActivity(tx, {
          ticketId,
          userId: session.user.id,
          action: "EDITED",
        });
      }

      return updated;
    });

    return { success: true, data: ticket };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("ticket.update_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Failed to update ticket" };
  }
}

export async function moveTicket(input: {
  ticketId: string;
  toColumnId: string;
  toOrder: number;
}): Promise<Result<Ticket>> {
  try {
    const session = await getSession();
    const parsed = moveTicketSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { ticketId, toColumnId, toOrder } = parsed.data;
    await assertTicketAccess(viewerOf(session.user), ticketId);

    const [existingTicket, toColumn] = await Promise.all([
      prisma.ticket.findUnique({
        where: { id: ticketId },
        include: { column: { select: { name: true, category: true } } },
      }),
      prisma.column.findUnique({ where: { id: toColumnId }, select: { name: true, id: true, boardId: true, category: true } }),
    ]);

    if (!existingTicket) return { success: false, error: "Ticket not found" };
    if (!toColumn) return { success: false, error: "Target column not found" };
    if (toColumn.boardId !== existingTicket.boardId) {
      return { success: false, error: "Cannot move a ticket to another board" };
    }

    // Checked OUTSIDE the transaction so an unmigrated DB can't abort it.
    const managed = await isTrackerManaged(ticketId);

    const fromColumnName = existingTicket.column.name;
    const toColumnName = toColumn.name;
    // "Done" is a column category, not a name: renaming "Done" to "Shipped" keeps completion dates right.
    const isDone = toColumn.category === "DONE";
    const wasInDone = existingTicket.column.category === "DONE";

    const ticket = await prisma.$transaction(async (tx) => {
      // Mirrored Page Tracker cards: assignee-only, owner-legal transitions only.
      if (managed) {
        await applyLinkedMove(
          tx,
          { id: session.user.id, role: session.user.role },
          ticketId,
          existingTicket.columnId,
          { id: toColumn.id, name: toColumn.name, category: toColumn.category }
        );
      }

      // toOrder is a POSITION (tickets before it in board order), not a stored
      // order: see lib/board/ordering.ts. Lock the destination column row first
      // so two drops into the same column are placed one after the other.
      await tx.column.update({ where: { id: toColumnId }, data: { order: { increment: 0 } } });
      const others = { boardId: existingTicket.boardId, columnId: toColumnId, id: { not: ticketId } };
      const BOARD_ORDER = [{ order: "asc" as const }, { id: "asc" as const }];
      const around = await tx.ticket.findMany({
        where: others,
        orderBy: BOARD_ORDER,
        skip: Math.max(0, toOrder - 1),
        take: toOrder === 0 ? 1 : 2,
        select: { id: true, order: true },
      });
      let prev: OrderedRef | null = toOrder === 0 ? null : around[0] ?? null;
      const next: OrderedRef | null = toOrder === 0 ? around[0] ?? null : around[1] ?? null;
      if (toOrder > 0 && !prev) {
        // Past the end: go after the current last ticket.
        prev = await tx.ticket.findFirst({ where: others, orderBy: [{ order: "desc" }, { id: "desc" }], select: { id: true, order: true } });
      }
      const plan = planInsert(prev, next);
      if (plan.kind === "shift") {
        await tx.ticket.updateMany({ where: { ...others, ...afterWhere(plan.after) }, data: { order: { increment: 2 } } });
      }

      const updated = await tx.ticket.update({
        where: { id: ticketId },
        data: {
          columnId: toColumnId,
          order: plan.order,
          ...(isDone && !wasInDone && { completedAt: new Date() }),
          ...(!isDone && wasInDone && { completedAt: null }),
        },
      });

      if (wasInDone && !isDone) {
        await logActivity(tx, {
          ticketId,
          userId: session.user.id,
          action: "REOPENED",
          fromValue: fromColumnName,
          toValue: toColumnName,
        });
      } else {
        await logActivity(tx, {
          ticketId,
          userId: session.user.id,
          action: "MOVED",
          fromValue: fromColumnName,
          toValue: toColumnName,
        });
      }

      return updated;
    });

    return { success: true, data: ticket };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    if (error instanceof ActionError) return { success: false, error: error.message };
    log.error("ticket.move_failed", { error, ticketId: logId(input?.ticketId), toColumnId: logId(input?.toColumnId) });
    return { success: false, error: "Failed to move ticket" };
  }
}

export async function assignTicket(input: {
  ticketId: string;
  assigneeId: string | null;
}): Promise<Result<Ticket>> {
  try {
    const session = await getSession();
    const parsed = assignTicketSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { ticketId, assigneeId } = parsed.data;
    await assertTicketAccess(viewerOf(session.user), ticketId);

    if (await isTrackerManaged(ticketId)) return { success: false, error: TRACKER_MANAGED_MESSAGE };

    // Parallelise: fetch existing ticket and new assignee simultaneously
    const [existingTicket, newAssignee] = await Promise.all([
      prisma.ticket.findUnique({
        where: { id: ticketId },
        include: { assignee: { select: { displayName: true } } },
      }),
      assigneeId
        ? prisma.user.findUnique({ where: { id: assigneeId }, select: { displayName: true, isActive: true } })
        : Promise.resolve(null),
    ]);
    if (!existingTicket) return { success: false, error: "Ticket not found" };
    if (assigneeId) {
      // Only active people can be given work (QA-13). Admins can be given work like anyone else.
      if (!newAssignee || !newAssignee.isActive) return { success: false, error: "That person isn't an active member" };
      // A NEW assignee must be able to open the board (QA-14); re-saving the current one is fine.
      if (assigneeId !== existingTicket.assigneeId) {
        const ok = await prisma.user.count({ where: { id: assigneeId, ...usersWithBoardAccessWhere(existingTicket.boardId) } });
        if (!ok) return { success: false, error: ASSIGNEE_NO_BOARD_ACCESS_MESSAGE };
      }
    }
    const newAssigneeName = newAssignee?.displayName;

    const ticket = await prisma.$transaction(async (tx) => {
      const updated = await tx.ticket.update({
        where: { id: ticketId },
        data: { assigneeId },
      });

      await logActivity(tx, {
        ticketId,
        userId: session.user.id,
        action: assigneeId ? "ASSIGNED" : "UNASSIGNED",
        fromValue: existingTicket.assignee?.displayName,
        toValue: newAssigneeName,
      });

      return updated;
    });

    if (assigneeId && assigneeId !== existingTicket.assigneeId) {
      await notifyTicketAssigned({
        ticket: { id: ticketId, title: existingTicket.title },
        userIds: [assigneeId],
        actor: { id: session.user.id, name: session.user.displayName ?? session.user.username ?? "Someone" },
      });
    }

    return { success: true, data: ticket };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("ticket.assign_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Failed to assign ticket" };
  }
}

export async function addLabel(input: {
  ticketId: string;
  labelId: string;
}): Promise<Result<Ticket>> {
  try {
    const session = await getSession();
    const parsed = labelTicketSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { ticketId, labelId } = parsed.data;
    await assertTicketAccess(viewerOf(session.user), ticketId);

    const label = await prisma.label.findUnique({ where: { id: labelId } });
    if (!label) return { success: false, error: "Label not found" };

    const ticket = await prisma.$transaction(async (tx) => {
      const updated = await tx.ticket.update({
        where: { id: ticketId },
        data: { labels: { connect: { id: labelId } } },
      });

      await logActivity(tx, {
        ticketId,
        userId: session.user.id,
        action: "LABEL_ADDED",
        toValue: label.name,
      });

      return updated;
    });

    return { success: true, data: ticket };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("ticket.label_add_failed", { error, ticketId: logId(input?.ticketId), labelId: logId(input?.labelId) });
    return { success: false, error: "Failed to add label" };
  }
}

export async function removeLabel(input: {
  ticketId: string;
  labelId: string;
}): Promise<Result<Ticket>> {
  try {
    const session = await getSession();
    const parsed = labelTicketSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { ticketId, labelId } = parsed.data;
    await assertTicketAccess(viewerOf(session.user), ticketId);

    const label = await prisma.label.findUnique({ where: { id: labelId } });
    if (!label) return { success: false, error: "Label not found" };

    const ticket = await prisma.$transaction(async (tx) => {
      const updated = await tx.ticket.update({
        where: { id: ticketId },
        data: { labels: { disconnect: { id: labelId } } },
      });

      await logActivity(tx, {
        ticketId,
        userId: session.user.id,
        action: "LABEL_REMOVED",
        fromValue: label.name,
      });

      return updated;
    });

    return { success: true, data: ticket };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("ticket.label_remove_failed", { error, ticketId: logId(input?.ticketId), labelId: logId(input?.labelId) });
    return { success: false, error: "Failed to remove label" };
  }
}

export async function deleteTicket(input: {
  ticketId: string;
}): Promise<Result<void>> {
  try {
    const session = await getSession();
    const parsed = deleteTicketSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { ticketId } = parsed.data;
    await assertTicketAccess(viewerOf(session.user), ticketId);

    if (await isTrackerManaged(ticketId)) return { success: false, error: TRACKER_MANAGED_MESSAGE };

    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      select: { createdById: true },
    });
    if (!ticket) return { success: false, error: "Ticket not found" };

    // Only ADMIN or the original creator can delete
    const isAdmin = session.user.role === Role.ADMIN;
    const isCreator = ticket.createdById === session.user.id;
    if (!isAdmin && !isCreator) {
      return { success: false, error: "You don't have permission to delete this ticket" };
    }

    await prisma.ticket.delete({ where: { id: ticketId } });

    return { success: true, data: undefined };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("ticket.delete_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Failed to delete ticket" };
  }
}
