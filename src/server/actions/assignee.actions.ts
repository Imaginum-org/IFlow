"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activity";
import { z } from "zod";
import type { Ticket } from "@prisma/client";
import { TRACKER_MANAGED_MESSAGE, isTrackerManaged } from "@/lib/page-tracker/server";
import { assertTicketAccess, BoardAccessError, usersWithBoardAccessWhere, viewerOf } from "@/lib/authz/boards";
import { log, logId } from "@/lib/log";
import { addWatchers, notifyTicket, notifyTicketAssigned } from "@/lib/notify";

type Result<T> = { success: true; data: T } | { success: false; error: string };

const NO_BOARD_ACCESS_MESSAGE = "Someone you picked can't open this board. An admin can add them in People → Manage access.";

const setAssigneesSchema = z.object({
  ticketId: z.string().cuid(),
  assigneeIds: z.array(z.string().cuid()).max(10, "Max 10 assignees"),
});

/**
 * Multi-assign: replaces the ticket's assignee set.
 * Keeps legacy `Ticket.assigneeId` in sync (first id = primary) so every
 * existing query (board, my-tasks, calendar, reports) keeps working unchanged.
 */
export async function setTicketAssignees(input: {
  ticketId: string;
  assigneeIds: string[];
}): Promise<Result<Ticket>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };

    const parsed = setAssigneesSchema.safeParse(input);
    if (!parsed.success)
      return { success: false, error: parsed.error.errors[0].message };

    const { ticketId, assigneeIds } = parsed.data;
    await assertTicketAccess(viewerOf(session.user), ticketId);
    if (await isTrackerManaged(ticketId)) return { success: false, error: TRACKER_MANAGED_MESSAGE };
    const uniqueIds = Array.from(new Set(assigneeIds));

    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        assignee: { select: { displayName: true } },
        extraAssignees: { select: { userId: true } },
      },
    });
    if (!ticket) return { success: false, error: "Ticket not found" };

    // People given the ticket by this call (they get a notification once it's saved).
    const current = new Set([ticket.assigneeId, ...ticket.extraAssignees.map((a) => a.userId)].filter(Boolean));
    const added = uniqueIds.filter((id) => !current.has(id));

    // Every assignee must be an active user (QA-13). Admins can be given work like anyone else.
    if (uniqueIds.length > 0) {
      const users = await prisma.user.findMany({
        where: { id: { in: uniqueIds }, isActive: true },
        select: { id: true },
      });
      if (users.length !== uniqueIds.length)
        return { success: false, error: "One or more users are invalid" };

      // NEW assignees must be able to open the board (QA-14): assigning work
      // would otherwise hand the ticket to someone outside the board. People
      // already assigned keep their place even if their board access ended.
      if (added.length > 0) {
        const allowed = await prisma.user.count({ where: { id: { in: added }, ...usersWithBoardAccessWhere(ticket.boardId) } });
        if (allowed !== added.length)
          return { success: false, error: NO_BOARD_ACCESS_MESSAGE };
      }
    }

    const primaryId = uniqueIds[0] ?? null;

    try {
      const updated = await prisma.$transaction(async (tx) => {
        await tx.ticketAssignee.deleteMany({ where: { ticketId } });
        if (uniqueIds.length > 0) {
          await tx.ticketAssignee.createMany({
            data: uniqueIds.map((userId) => ({ ticketId, userId })),
          });
        }
        const t = await tx.ticket.update({
          where: { id: ticketId },
          data: { assigneeId: primaryId },
        });

        const prevName = ticket.assignee?.displayName ?? "Unassigned";
        await logActivity(tx, {
          ticketId,
          userId: session.user.id,
          action: primaryId ? "ASSIGNED" : "UNASSIGNED",
          fromValue: prevName,
          toValue: uniqueIds.length > 1 ? `${uniqueIds.length} people` : undefined,
        });
        return t;
      });

      const actor = { id: session.user.id, name: session.user.displayName ?? session.user.username ?? "Someone" };
      await addWatchers(ticketId, added);
      await notifyTicketAssigned({ ticket: { id: ticketId, title: ticket.title }, userIds: added, actor });
      const removed = [...current].filter((id) => id && !uniqueIds.includes(id as string));
      if (added.length > 0 || removed.length > 0) {
        // Watchers hear who has it now; the people just added already got "assigned you".
        const names = uniqueIds.length
          ? (await prisma.user.findMany({ where: { id: { in: uniqueIds } }, select: { id: true, displayName: true } }))
              .sort((a, b) => uniqueIds.indexOf(a.id) - uniqueIds.indexOf(b.id))
              .map((u) => u.displayName)
          : [];
        const who = names.length <= 2 ? names.join(" and ") : `${names[0]} and ${names.length - 1} others`;
        await notifyTicket({
          ticketId,
          actor,
          summary: (key) => (names.length ? `assigned ${key} to ${who}` : `unassigned ${key}`),
          skip: added,
        });
      }

      return { success: true, data: updated };
    } catch (txError: any) {
      // Fallback ONLY when the additive TicketAssignee table is missing
      // (pre-migration DBs): keep legacy single-assignee behavior.
      // Any other error is a real failure and must surface.
      const isMissingTable =
        txError?.code === "P2021" ||
        String(txError?.message ?? "").includes("TicketAssignee");
      if (!isMissingTable) {
        log.error("ticket.assignees_update_failed", { error: txError, ticketId });
        return { success: false, error: "Failed to update assignees" };
      }
      log.error("ticket.assignees_single_fallback", { error: txError, ticketId });
      const fallback = await prisma.$transaction(async (tx) => {
        const t = await tx.ticket.update({
          where: { id: ticketId },
          data: { assigneeId: primaryId },
        });
        await logActivity(tx, {
          ticketId,
          userId: session.user.id,
          action: primaryId ? "ASSIGNED" : "UNASSIGNED",
          fromValue: ticket.assignee?.displayName,
        });
        return t;
      });
      return { success: true, data: fallback };
    }
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("ticket.assignees_update_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Failed to update assignees" };
  }
}
