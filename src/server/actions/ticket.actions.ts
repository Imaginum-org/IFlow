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
  setTicketParentSchema,
  type STANDALONE_TICKET_TYPES,
} from "@/lib/validators";
import { defaultCreateColumn } from "@/lib/columns";
import { issueKey } from "@/lib/board/keys";
import { parentProblem, typeChange } from "@/lib/board/hierarchy";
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
import { addWatchers, notifyTicket, notifyTicketAssigned } from "@/lib/notify";
import { postIssueEvent } from "@/lib/chat/notify";
import { recordSprintChanges, sprintSide } from "@/lib/sprints/record";

type Result<T> = { success: true; data: T } | { success: false; error: string };

async function getSession() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");
  return session;
}

type SessionUser = { id: string; displayName?: string | null; username?: string | null };
const actorOf = (u: SessionUser) => ({ id: u.id, name: u.displayName ?? u.username ?? "Someone" });
const PRIORITY_WORD: Record<string, string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High", URGENT: "Urgent" };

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
  type?: (typeof STANDALONE_TICKET_TYPES)[number] | "SUBTASK";
  parentId?: string | null;
  description?: string;
  priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  assigneeIds?: string[];
  labelIds?: string[];
  dueDate?: string | null;
  /** A sprint of this board (Scrum), "active" for its running sprint, or null/absent for the backlog. */
  sprintId?: string | null;
}): Promise<Result<Ticket & { key: string }>> {
  try {
    const session = await getSession();
    const parsed = createTicketSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { boardId, title, priority, dueDate } = parsed.data;
    const type = parsed.data.type ?? "TASK";
    const parentId = parsed.data.parentId ?? null;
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
    // Sprint (Scrum boards): an open sprint of this board. Sub-tasks always follow their parent.
    let sprintId: string | null = null;
    if (parsed.data.sprintId) {
      const sprint = await prisma.sprint.findFirst({
        where: parsed.data.sprintId === "active" ? { boardId, state: "ACTIVE" } : { boardId, id: parsed.data.sprintId, state: { not: "CLOSED" } },
        select: { id: true },
      });
      if (!sprint && parsed.data.sprintId !== "active") return { success: false, error: "That sprint isn't open on this board" };
      sprintId = sprint?.id ?? null;
    }
    if (parentId) {
      // The parent is on the same board (parentProblem), which the creator can open.
      const parent = await prisma.ticket.findUnique({ where: { id: parentId }, select: { id: true, type: true, boardId: true, sprintId: true } });
      if (!parent) return { success: false, error: "The parent issue no longer exists" };
      const problem = parentProblem({ id: "", type, boardId }, parent);
      if (problem) return { success: false, error: problem };
      if (type === "SUBTASK") sprintId = parent.sprintId;
    } else if (type === "SUBTASK") {
      return { success: false, error: "A sub-task needs a parent issue" };
    }
    // Epics span sprints: they are never planned into one.
    if (type === "EPIC") sprintId = null;

    const maxOrder = await prisma.ticket.aggregate({ where: { columnId: targetColumn.id }, _max: { order: true } });
    const order = (maxOrder._max.order ?? -1) + 1;

    const ticket = await prisma.$transaction(async (tx) => {
      const t = await tx.ticket.create({
        data: {
          boardId,
          columnId: targetColumn.id,
          title,
          type,
          parentId,
          sprintId,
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
      // Created straight into the running sprint: the burndown hears about it.
      await recordSprintChanges(tx, [{ ticketId: t.id, before: null, after: sprintSide(t, targetColumn.category) }], session.user.id);

      return t;
    });

    await addWatchers(ticket.id, [session.user.id, ...assigneeIds]);
    if (assigneeIds.length > 0) {
      await notifyTicketAssigned({ ticket: { id: ticket.id, title: ticket.title }, userIds: assigneeIds, actor: actorOf(session.user) });
    }
    // The project's chat channels hear about new issues (readers see the title only if they can open it).
    await postIssueEvent({ orgId: session.user.orgId, ticketId: ticket.id, actorId: session.user.id, text: "created" });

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

    const current = await prisma.ticket.findUnique({
      where: { id: ticketId },
      select: {
        type: true,
        sprintId: true,
        storyPoints: true,
        column: { select: { category: true } },
        parent: { select: { type: true, number: true, board: { select: { key: true } } } },
        children: { select: { type: true } },
      },
    });
    if (!current) return { success: false, error: "Issue not found" };
    const change = typeChange(current.type, type, { parentType: current.parent?.type ?? null, childTypes: current.children.map((c) => c.type) });
    if ("problem" in change) return { success: false, error: change.problem };
    const ticket = await prisma.$transaction(async (tx) => {
      // Epics span sprints (W4): an issue that becomes one leaves its sprint.
      const updated = await tx.ticket.update({
        where: { id: ticketId },
        data: { type, ...(change.clearParent && { parentId: null }), ...(type === "EPIC" && { sprintId: null }) },
      });
      await recordSprintChanges(
        tx,
        [{ ticketId, before: sprintSide(current, current.column.category), after: sprintSide(updated, current.column.category) }],
        session.user.id,
      );
      if (current.type !== type) {
        await logActivity(tx, { ticketId, userId: session.user.id, action: "TYPE_CHANGED", fromValue: current.type, toValue: type });
      }
      if (change.clearParent && current.parent) {
        await logActivity(tx, {
          ticketId,
          userId: session.user.id,
          action: "PARENT_CHANGED",
          fromValue: issueKey(current.parent.board.key, current.parent.number),
        });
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

/**
 * Puts an issue under a parent (an epic, or for a sub-task its story/task/bug), or removes the
 * parent (`parentId: null`; a sub-task always keeps one). Rules: src/lib/board/hierarchy.ts.
 * Needs access to the board, not just the issue: the parent is chosen from the board's issues.
 */
export async function setTicketParent(input: { ticketId: string; parentId: string | null }): Promise<Result<{ parentId: string | null }>> {
  try {
    const session = await getSession();
    const parsed = setTicketParentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { ticketId, parentId } = parsed.data;
    const viewer = viewerOf(session.user);
    await assertTicketAccess(viewer, ticketId);

    const child = await prisma.ticket.findUnique({
      where: { id: ticketId },
      select: { id: true, type: true, boardId: true, parentId: true, parent: { select: { number: true, board: { select: { key: true } } } } },
    });
    if (!child) return { success: false, error: "Issue not found" };
    await assertBoardAccess(viewer, child.boardId);
    if (child.parentId === parentId) return { success: true, data: { parentId } };

    const parent = parentId
      ? await prisma.ticket.findUnique({ where: { id: parentId }, select: { id: true, type: true, boardId: true, number: true, sprintId: true, board: { select: { key: true } } } })
      : null;
    if (parentId && !parent) return { success: false, error: "The parent issue no longer exists" };
    const problem = parentProblem(child, parent);
    if (problem) return { success: false, error: problem };

    await prisma.$transaction(async (tx) => {
      // A sub-task is in its parent's sprint (W4); sub-tasks don't count toward the burndown.
      await tx.ticket.update({ where: { id: ticketId }, data: { parentId, ...(child.type === "SUBTASK" && parent ? { sprintId: parent.sprintId } : {}) } });
      await logActivity(tx, {
        ticketId,
        userId: session.user.id,
        action: "PARENT_CHANGED",
        fromValue: child.parent ? issueKey(child.parent.board.key, child.parent.number) : undefined,
        toValue: parent ? issueKey(parent.board.key, parent.number) : undefined,
      });
    });
    return { success: true, data: { parentId } };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("ticket.parent_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Couldn't change the parent" };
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

    // Watchers hear about priority and due date changes (title and text edits stay quiet).
    if (changes.priority !== undefined && changes.priority !== existingTicket.priority) {
      const word = PRIORITY_WORD[changes.priority] ?? changes.priority;
      await notifyTicket({ ticketId, actor: actorOf(session.user), summary: (key) => `set ${key} to ${word} priority` });
    } else if (
      changes.dueDate !== undefined &&
      (changes.dueDate ? new Date(changes.dueDate).getTime() : null) !== (existingTicket.dueDate?.getTime() ?? null)
    ) {
      await notifyTicket({
        ticketId,
        actor: actorOf(session.user),
        summary: (key) => (changes.dueDate ? `changed the due date of ${key}` : `removed the due date of ${key}`),
      });
    }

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
      if (isDone !== wasInDone) {
        await recordSprintChanges(
          tx,
          [{ ticketId, before: sprintSide(existingTicket, existingTicket.column.category), after: sprintSide(updated, toColumn.category) }],
          session.user.id,
        );
      }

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

    if (existingTicket.columnId !== toColumnId) {
      await notifyTicket({
        ticketId,
        actor: actorOf(session.user),
        summary: (key) => (wasInDone && !isDone ? `reopened ${key} in ${toColumnName}` : `moved ${key} to ${toColumnName}`),
      });
      await postIssueEvent({
        orgId: session.user.orgId,
        ticketId,
        actorId: session.user.id,
        text: wasInDone && !isDone ? `reopened it in ${toColumnName}` : `moved it to ${toColumnName}`,
      });
    }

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

    if (assigneeId !== existingTicket.assigneeId) {
      if (assigneeId) {
        await addWatchers(ticketId, [assigneeId]);
        await notifyTicketAssigned({ ticket: { id: ticketId, title: existingTicket.title }, userIds: [assigneeId], actor: actorOf(session.user) });
      }
      await notifyTicket({
        ticketId,
        actor: actorOf(session.user),
        summary: (key) => (newAssigneeName ? `assigned ${key} to ${newAssigneeName}` : `unassigned ${key}`),
        skip: assigneeId ? [assigneeId] : [],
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
      select: { createdById: true, sprintId: true, storyPoints: true, type: true, column: { select: { category: true } } },
    });
    if (!ticket) return { success: false, error: "Ticket not found" };

    // Only ADMIN or the original creator can delete
    const isAdmin = session.user.role === Role.ADMIN;
    const isCreator = ticket.createdById === session.user.id;
    if (!isAdmin && !isCreator) {
      return { success: false, error: "You don't have permission to delete this ticket" };
    }

    // Sub-tasks go with their parent (as in Jira); issues under a deleted epic just lose the epic.
    // Sub-tasks are never Page Tracker mirrors (those are created as tasks), but skip any that is.
    await prisma.$transaction(async (tx) => {
      // Deleted from the running sprint: its remaining work leaves the burndown.
      await recordSprintChanges(tx, [{ ticketId: null, before: sprintSide(ticket, ticket.column.category), after: null }], session.user.id);
      await tx.ticket.deleteMany({ where: { parentId: ticketId, type: "SUBTASK", workItem: { is: null } } });
      await tx.ticket.delete({ where: { id: ticketId } });
    });

    return { success: true, data: undefined };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("ticket.delete_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Failed to delete ticket" };
  }
}
