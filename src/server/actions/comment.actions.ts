"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activity";
import { addCommentSchema } from "@/lib/validators";
import { extractMentionedUserIds } from "@/lib/mentions";
import { assertTicketAccess, BoardAccessError, usersWithTicketAccessWhere, viewerOf } from "@/lib/authz/boards";
import { log, logId } from "@/lib/log";
import { addWatchers, notifyTicket, previewText } from "@/lib/notify";
import type { Comment } from "@prisma/client";

type Result<T> = { success: true; data: T } | { success: false; error: string };

export async function addComment(input: {
  ticketId: string;
  body: string;
}): Promise<Result<Comment>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };

    const parsed = addCommentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { ticketId, body } = parsed.data;
    await assertTicketAccess(viewerOf(session.user), ticketId);

    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      select: { id: true, title: true, boardId: true },
    });
    if (!ticket) return { success: false, error: "Ticket not found" };

    const comment = await prisma.$transaction(async (tx) => {
      const c = await tx.comment.create({
        data: {
          ticketId,
          authorId: session.user.id,
          body,
        },
      });

      await logActivity(tx, {
        ticketId,
        userId: session.user.id,
        action: "COMMENTED",
        toValue: previewText(body, 100),
      });

      return c;
    });

    const authorName = session.user.displayName ?? session.user.username ?? "Someone";
    const preview = previewText(body, 140);
    // @mentions → in-portal notifications (fail-soft: never break commenting
    // if the additive Notification table hasn't been migrated yet).
    let mentionedIds: string[] = [];
    try {
      // Only people who may open this ticket are matched (QA-14): mentioning
      // someone without access notifies no one and reveals nothing.
      const members = await prisma.user.findMany({
        where: { isActive: true, ...usersWithTicketAccessWhere(ticket) },
        select: { id: true, username: true, displayName: true },
      });
      mentionedIds = extractMentionedUserIds(body, members, session.user.id);
      if (mentionedIds.length > 0) {
        await prisma.notification.createMany({
          data: mentionedIds.map((userId) => ({
            userId,
            actorId: session.user.id,
            type: "MENTION",
            title: `${authorName} mentioned you`,
            body: `${ticket.title}: ${preview}`,
            ticketId,
            commentId: comment.id,
          })),
        });
      }
    } catch (mentionError) {
      log.error("comment.mention_notify_failed", { error: mentionError, ticketId, commentId: comment.id });
    }

    // The author now watches the issue; the other watchers hear about the comment
    // (except the people it @mentions, who were just told).
    await addWatchers(ticketId, [session.user.id]);
    await notifyTicket({
      ticketId,
      actor: { id: session.user.id, name: authorName },
      summary: (key) => `commented on ${key}`,
      body: preview,
      commentId: comment.id,
      skip: mentionedIds,
    });

    return { success: true, data: comment };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("comment.create_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Failed to add comment" };
  }
}
