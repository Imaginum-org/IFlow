import type { ActivityAction } from "@prisma/client";
import type { Tx } from "@/lib/prisma";

type PrismaTransactionClient = Tx;

/**
 * Writes an ActivityLog row AND updates Ticket.lastActivityAt in the same transaction.
 * Must be called from inside every server action that touches a ticket.
 */
export async function logActivity(
  tx: PrismaTransactionClient,
  params: {
    ticketId: string;
    userId: string;
    action: ActivityAction;
    fromValue?: string;
    toValue?: string;
  }
): Promise<void> {
  const { ticketId, userId, action, fromValue, toValue } = params;

  // Sequential awaits: Prisma interactive transactions do not support
  // concurrent queries on the same transaction client.
  await tx.activityLog.create({
    data: {
      ticketId,
      userId,
      action,
      fromValue,
      toValue,
    },
  });
  await tx.ticket.update({
    where: { id: ticketId },
    data: { lastActivityAt: new Date() },
  });
}
