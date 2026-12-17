"use server";

/**
 * Clone an issue, as Jira does: a copy on the same board, starting in the board's first column,
 * with the same type, epic, description, priority, points, labels, assignees and due date.
 * Optionally its sub-tasks (copied the same way) and its sprint. The copy is linked to the
 * original ("relates to"), and both issues' activity says so. Every copy goes through
 * createTicket, so the usual rules (board access, hierarchy, sprints) apply unchanged.
 */
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activity";
import { assertTicketAccess, BoardAccessError, usersWithBoardAccessWhere, viewerOf } from "@/lib/authz/boards";
import { issueKey } from "@/lib/board/keys";
import { storedLink } from "@/lib/board/links";
import { ticketTitleSchema } from "@/lib/validators";
import { log, logId } from "@/lib/log";
import { rateLimit } from "@/lib/rate-limit";
import { createTicket } from "./ticket.actions";
import { setStoryPoints } from "./sprint.actions";
import { z } from "zod";

type Result<T> = { success: true; data: T } | { success: false; error: string };

const cloneSchema = z.object({
  ticketId: z.string().cuid(),
  title: z.string().trim().pipe(ticketTitleSchema),
  withSubtasks: z.boolean().default(false),
  keepSprint: z.boolean().default(false),
});

/** More sub-tasks than this are left behind (the clone says how many were copied). */
const MAX_SUBTASKS = 50;

const SOURCE_SELECT = {
  id: true,
  number: true,
  title: true,
  type: true,
  description: true,
  priority: true,
  storyPoints: true,
  dueDate: true,
  parentId: true,
  sprintId: true,
  boardId: true,
  board: { select: { key: true } },
  sprint: { select: { state: true } },
  labels: { select: { id: true } },
  extraAssignees: { select: { userId: true } },
  assigneeId: true,
} as const;

export async function cloneTicket(input: { ticketId: string; title: string; withSubtasks?: boolean; keepSprint?: boolean }): Promise<
  Result<{ id: string; key: string; subtasks: number }>
> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const parsed = cloneSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const limited = await rateLimit(`clone:user:${session.user.id}`, 20, 60_000);
    if (!limited.ok) return { success: false, error: "Too many clones at once. Wait a minute and try again." };
    const { ticketId, title, withSubtasks, keepSprint } = parsed.data;
    await assertTicketAccess(viewerOf(session.user), ticketId);

    const source = await prisma.ticket.findUnique({ where: { id: ticketId }, select: SOURCE_SELECT });
    if (!source) return { success: false, error: "Issue not found" };
    if (source.type === "SUBTASK") return { success: false, error: "Clone the parent issue to copy its sub-tasks" };

    const children = withSubtasks
      ? await prisma.ticket.findMany({ where: { parentId: source.id, type: "SUBTASK" }, orderBy: { number: "asc" }, take: MAX_SUBTASKS, select: SOURCE_SELECT })
      : [];

    // People who've left, or can no longer open the board, are dropped instead of failing the clone.
    const wanted = Array.from(new Set([source.assigneeId, ...source.extraAssignees.map((a) => a.userId), ...children.flatMap((c) => [c.assigneeId, ...c.extraAssignees.map((a) => a.userId)])].filter((x): x is string => !!x)));
    const allowed = new Set(
      wanted.length
        ? (await prisma.user.findMany({ where: { id: { in: wanted }, isActive: true, ...usersWithBoardAccessWhere(source.boardId) }, select: { id: true } })).map((u) => u.id)
        : []
    );
    const peopleOf = (t: typeof source) =>
      Array.from(new Set([t.assigneeId, ...t.extraAssignees.map((a) => a.userId)].filter((x): x is string => !!x && allowed.has(x))));

    const sprintId = keepSprint && source.sprintId && source.sprint?.state !== "CLOSED" ? source.sprintId : null;
    const created = await createTicket({
      boardId: source.boardId,
      title,
      type: source.type,
      parentId: source.parentId,
      description: source.description ?? undefined,
      priority: source.priority,
      assigneeIds: peopleOf(source),
      labelIds: source.labels.map((l) => l.id),
      dueDate: source.dueDate?.toISOString() ?? null,
      sprintId,
    });
    if (!created.success) return created;
    const clone = created.data;
    if (source.storyPoints !== null && source.type !== "EPIC") await setStoryPoints({ ticketId: clone.id, points: source.storyPoints });

    let copied = 0;
    for (const child of children) {
      const sub = await createTicket({
        boardId: source.boardId,
        title: child.title,
        type: "SUBTASK",
        parentId: clone.id,
        description: child.description ?? undefined,
        priority: child.priority,
        assigneeIds: peopleOf(child),
        labelIds: child.labels.map((l) => l.id),
        dueDate: child.dueDate?.toISOString() ?? null,
      });
      if (!sub.success) {
        log.warn("ticket.clone_subtask_failed", { ticketId: logId(child.id), error: sub.error });
        continue;
      }
      copied++;
      if (child.storyPoints !== null) await setStoryPoints({ ticketId: sub.data.id, points: child.storyPoints });
    }

    // Linked both ways, as "relates to", with a note on each issue's activity.
    const sourceKey = issueKey(source.board.key, source.number);
    await prisma.$transaction(async (tx) => {
      await tx.ticketLink.create({ data: storedLink("RELATES", clone.id, source.id) });
      await logActivity(tx, { ticketId: clone.id, userId: session.user.id, action: "LINK_ADDED", toValue: `cloned from ${sourceKey}` });
      await logActivity(tx, { ticketId: source.id, userId: session.user.id, action: "LINK_ADDED", toValue: `cloned as ${clone.key}` });
    });

    return { success: true, data: { id: clone.id, key: clone.key, subtasks: copied } };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("ticket.clone_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Couldn't clone the issue" };
  }
}
