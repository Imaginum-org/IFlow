import { prisma } from "@/lib/prisma";
import { log } from "@/lib/log";

/** Notification type for a board ticket handed to someone (Page Tracker uses WORK_ASSIGNED). */
export const TICKET_ASSIGNED = "TICKET_ASSIGNED";

/**
 * Tells people they were just given a ticket. Fail-soft: an error here is
 * logged and never undoes or fails the assignment itself.
 *
 * No board-access filter is needed: assignees can always open their own
 * ticket (src/lib/authz/board-policy.ts), and new assignees are checked for
 * board access before they are saved.
 */
export async function notifyTicketAssigned(opts: {
  ticket: { id: string; title: string };
  userIds: readonly string[];
  actor: { id: string; name: string };
}): Promise<void> {
  const ids = Array.from(new Set(opts.userIds)).filter((id) => id && id !== opts.actor.id);
  if (ids.length === 0) return;
  try {
    const recipients = await prisma.user.findMany({
      where: { id: { in: ids }, isActive: true },
      select: { id: true },
    });
    if (recipients.length === 0) return;
    await prisma.notification.createMany({
      data: recipients.map((r) => ({
        userId: r.id,
        actorId: opts.actor.id,
        type: TICKET_ASSIGNED,
        title: `${opts.actor.name} assigned you an issue`,
        body: opts.ticket.title.slice(0, 200),
        ticketId: opts.ticket.id,
      })),
    });
  } catch (error) {
    log.error("ticket.assign_notify_failed", { error, ticketId: opts.ticket.id });
  }
}
