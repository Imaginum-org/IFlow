"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activity";
import { addCommentSchema, commentBodySchema } from "@/lib/validators";
import { z } from "zod";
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

const editCommentSchema = z.object({ commentId: z.string().cuid(), body: commentBodySchema });
const deleteCommentSchema = z.object({ commentId: z.string().cuid() });

/**
 * Changes a comment's text (as in Jira): only its author, while they can still open the issue.
 * The comment then shows "edited". People newly @mentioned are not notified again: an edit is
 * a correction, not a new message.
 */
export async function editComment(input: { commentId: string; body: string }): Promise<Result<{ id: string; body: string; editedAt: Date }>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const parsed = editCommentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const comment = await prisma.comment.findUnique({ where: { id: parsed.data.commentId }, select: { id: true, authorId: true, ticketId: true, body: true } });
    if (!comment) return { success: false, error: "That comment no longer exists" };
    await assertTicketAccess(viewerOf(session.user), comment.ticketId);
    if (comment.authorId !== session.user.id) return { success: false, error: "Only the person who wrote a comment can edit it" };
    if (comment.body === parsed.data.body) return { success: true, data: { id: comment.id, body: comment.body, editedAt: new Date() } };
    const updated = await prisma.comment.update({
      where: { id: comment.id },
      data: { body: parsed.data.body, editedAt: new Date() },
      select: { id: true, body: true, editedAt: true },
    });
    return { success: true, data: { id: updated.id, body: updated.body, editedAt: updated.editedAt! } };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("comment.edit_failed", { error, commentId: logId(input?.commentId) });
    return { success: false, error: "Couldn't save the comment" };
  }
}

/** Deletes a comment: its author, or an admin. Notifications that pointed at it stay, without it. */
export async function deleteComment(input: { commentId: string }): Promise<Result<{ id: string }>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const parsed = deleteCommentSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const comment = await prisma.comment.findUnique({ where: { id: parsed.data.commentId }, select: { id: true, authorId: true, ticketId: true } });
    if (!comment) return { success: true, data: { id: parsed.data.commentId } };
    await assertTicketAccess(viewerOf(session.user), comment.ticketId);
    if (comment.authorId !== session.user.id && session.user.role !== "ADMIN") {
      return { success: false, error: "Only the person who wrote a comment, or an admin, can delete it" };
    }
    await prisma.comment.delete({ where: { id: comment.id } });
    return { success: true, data: { id: comment.id } };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("comment.delete_failed", { error, commentId: logId(input?.commentId) });
    return { success: false, error: "Couldn't delete the comment" };
  }
}
