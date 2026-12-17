"use server";

/**
 * W5: move an issue to another board, like Jira's "Move issue". The rules are in
 * src/lib/board/move.ts; the database gives each moved issue the new board's next number and
 * keeps its old key working (trigger ticket_board_move, TicketKeyAlias).
 *
 * Who may move an issue: someone who can open BOTH boards (being assigned to the issue is not
 * enough: an assignee without board access can't send work elsewhere).
 */
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isId } from "@/lib/validators";
import { issueKey } from "@/lib/board/keys";
import { boardChangeValues, planBoardMove, type MoveColumn } from "@/lib/board/move";
import { accessibleBoardIds, assertBoardAccess, BoardAccessError, boardAccessWhere, ticketHref, viewerOf } from "@/lib/authz/boards";
import { isTrackerManaged } from "@/lib/page-tracker/server";
import { recordSprintChanges, sprintSide } from "@/lib/sprints/record";
import { notifyTicket } from "@/lib/notify";
import { postIssueEvent } from "@/lib/chat/notify";
import { rateLimit } from "@/lib/rate-limit";
import { log, logId } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };

export type MoveTargetBoard = {
  id: string;
  name: string;
  key: string;
  projectName: string;
  columns: MoveColumn[];
};

/** Boards the viewer could move this issue to: every board they can open, except its own. */
export async function getMoveTargets(input: { ticketId: string }): Promise<Result<MoveTargetBoard[]>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    if (!isId(input?.ticketId)) return { success: false, error: "Issue not found" };
    const viewer = viewerOf(session.user);
    const ticket = await prisma.ticket.findUnique({ where: { id: input.ticketId }, select: { boardId: true } });
    if (!ticket) return { success: false, error: "Issue not found" };
    await assertBoardAccess(viewer, ticket.boardId);
    const boards = await prisma.board.findMany({
      where: { ...boardAccessWhere(viewer), id: { not: ticket.boardId } },
      select: {
        id: true,
        name: true,
        key: true,
        project: { select: { name: true } },
        columns: { select: { id: true, name: true, order: true, category: true }, orderBy: { order: "asc" } },
      },
      orderBy: [{ project: { name: "asc" } }, { name: "asc" }],
      take: 200,
    });
    return {
      success: true,
      data: boards.map((b) => ({ id: b.id, name: b.name, key: b.key, projectName: b.project.name, columns: b.columns })),
    };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: "Issue not found" };
    log.error("issue.move_targets_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Couldn't load the boards" };
  }
}

export async function moveIssueToBoard(input: {
  ticketId: string;
  toBoardId: string;
  /** Optional: the column on the new board; default = the same kind of column. */
  toColumnId?: string | null;
}): Promise<Result<{ key: string; oldKey: string; href: string; moved: number }>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    if (!isId(input?.ticketId) || !isId(input?.toBoardId) || (input.toColumnId != null && !isId(input.toColumnId))) {
      return { success: false, error: "Issue not found" };
    }
    if (!(await rateLimit(`issue-move:user:${session.user.id}`, 30, 60_000)).ok) {
      return { success: false, error: "Too many moves at once. Wait a minute." };
    }
    const viewer = viewerOf(session.user);
    const actorId = session.user.id;

    const ticket = await prisma.ticket.findUnique({
      where: { id: input.ticketId },
      select: {
        id: true,
        type: true,
        number: true,
        boardId: true,
        parentId: true,
        sprintId: true,
        storyPoints: true,
        column: { select: { category: true } },
        board: { select: { key: true, name: true, projectId: true } },
        children: { select: { id: true } },
      },
    });
    if (!ticket) return { success: false, error: "Issue not found" };
    try {
      await assertBoardAccess(viewer, ticket.boardId);
    } catch {
      return { success: false, error: "Issue not found" };
    }
    try {
      await assertBoardAccess(viewer, input.toBoardId);
    } catch {
      return { success: false, error: "Board not found" };
    }

    const target = await prisma.board.findUnique({
      where: { id: input.toBoardId },
      select: {
        id: true,
        name: true,
        key: true,
        department: true,
        projectId: true,
        columns: { select: { id: true, name: true, order: true, category: true } },
      },
    });
    if (!target) return { success: false, error: "Board not found" };

    const plan = planBoardMove(
      {
        id: ticket.id,
        type: ticket.type,
        boardId: ticket.boardId,
        projectId: ticket.board.projectId,
        parentId: ticket.parentId,
        sprintId: ticket.sprintId,
        columnCategory: ticket.column.category,
        trackerManaged: await isTrackerManaged(ticket.id),
        childIds: ticket.children.map((c) => c.id),
      },
      { id: target.id, projectId: target.projectId, columns: target.columns },
      input.toColumnId,
    );
    if ("problem" in plan) return { success: false, error: plan.problem };

    const oldKey = issueKey(ticket.board.key, ticket.number);
    const landing = target.columns.find((c) => c.id === plan.columnId)!;

    const result = await prisma.$transaction(async (tx) => {
      // Sub-tasks: same rules, each to the same kind of column it was in.
      const subtasks = plan.subtaskIds.length
        ? await tx.ticket.findMany({
            where: { id: { in: plan.subtaskIds } },
            select: { id: true, number: true, sprintId: true, storyPoints: true, type: true, column: { select: { category: true } } },
            orderBy: { number: "asc" },
          })
        : [];
      const sprintChanges: Parameters<typeof recordSprintChanges>[1][number][] = [];
      const moveOne = async (
        row: { id: string; number: number; sprintId: string | null; storyPoints: number | null; type: string; column: { category: MoveColumn["category"] } },
        columnId: string,
        extra: { parentId?: null },
      ) => {
        const col = target.columns.find((c) => c.id === columnId)!;
        const max = await tx.ticket.aggregate({ where: { columnId }, _max: { order: true } });
        const wasDone = row.column.category === "DONE";
        const isDone = col.category === "DONE";
        const updated = await tx.ticket.update({
          where: { id: row.id },
          data: {
            boardId: target.id,
            columnId,
            sprintId: null,
            // Releases belong to one board too (trigger ticket_version_board).
            fixVersionId: null,
            department: target.department,
            order: (max._max.order ?? -1) + 1,
            ...extra,
            ...(isDone && !wasDone && { completedAt: new Date() }),
            ...(!isDone && wasDone && { completedAt: null }),
          },
          select: { id: true, number: true },
        });
        sprintChanges.push({
          ticketId: row.id,
          before: sprintSide(row, row.column.category),
          after: sprintSide({ sprintId: null, storyPoints: row.storyPoints, type: row.type }, col.category),
        });
        const values = boardChangeValues(issueKey(ticket.board.key, row.number), ticket.board.name, issueKey(target.key, updated.number), target.name);
        await tx.activityLog.create({ data: { ticketId: row.id, userId: actorId, action: "BOARD_CHANGED", ...values } });
        return updated;
      };

      // The epic stays behind, so the issue leaves it (parents are on the same board).
      const moved = await moveOne(
        { id: ticket.id, number: ticket.number, sprintId: ticket.sprintId, storyPoints: ticket.storyPoints, type: ticket.type, column: ticket.column },
        plan.columnId,
        plan.leavesParent ? { parentId: null } : {},
      );
      for (const st of subtasks) {
        const col = target.columns.find((c) => c.category === st.column.category) ?? landing;
        await moveOne(st, col.id, {});
      }
      // A moved epic's issues stay on the old board, without an epic.
      if (plan.orphanedChildIds.length) {
        await tx.ticket.updateMany({ where: { id: { in: plan.orphanedChildIds }, parentId: ticket.id }, data: { parentId: null } });
        await tx.activityLog.createMany({
          data: plan.orphanedChildIds.map((id) => ({ ticketId: id, userId: actorId, action: "PARENT_CHANGED" as const, fromValue: oldKey })),
        });
      }
      await recordSprintChanges(tx, sprintChanges, actorId);
      return { number: moved.number, count: 1 + subtasks.length };
    });

    const key = issueKey(target.key, result.number);
    const actor = { id: actorId, name: session.user.displayName ?? session.user.username ?? "Someone" };
    await notifyTicket({ ticketId: ticket.id, actor, summary: (k) => `moved ${oldKey} to ${target.name} as ${k}` });
    await postIssueEvent({ orgId: session.user.orgId, ticketId: ticket.id, actorId, text: `moved it here from ${ticket.board.name} (was ${oldKey})` });

    const href = ticketHref({ id: ticket.id, boardId: target.id }, await accessibleBoardIds(viewer.id, viewer.role));
    return { success: true, data: { key, oldKey, href, moved: result.count } };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: "Issue not found" };
    log.error("issue.move_board_failed", { error, ticketId: logId(input?.ticketId), toBoardId: logId(input?.toBoardId) });
    return { success: false, error: "Couldn't move the issue" };
  }
}
