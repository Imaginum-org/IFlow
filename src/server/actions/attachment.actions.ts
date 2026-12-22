"use server";

/**
 * File attachments on issues. The browser uploads straight to Cloudinary with a short-lived
 * signature (the file never passes through our server, and the secret never leaves it); the
 * issue then records the file. Removing an attachment also deletes the file from Cloudinary.
 */
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activity";
import { assertTicketAccess, BoardAccessError, viewerOf } from "@/lib/authz/boards";
import { ATTACHMENT_MAX_BYTES, ATTACHMENTS_PER_ISSUE, isOwnAttachment } from "@/lib/attachments";
import { cloudinary, destroyFile, signFileUpload, type FileSignature } from "@/lib/cloudinary";
import { rateLimit } from "@/lib/rate-limit";
import { log, logId } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };

export type AttachmentSignature = FileSignature;

/** A signature for uploading files to this issue's company folder (needs access to the issue). */
export async function getAttachmentUploadSignature(input: { ticketId: string }): Promise<Result<AttachmentSignature>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Sign in to attach files" };
    const ticketId = z.string().cuid().safeParse(input?.ticketId);
    if (!ticketId.success) return { success: false, error: "Issue not found" };
    await assertTicketAccess(viewerOf(session.user), ticketId.data);
    if (!(await rateLimit(`attach-sign:user:${session.user.id}`, 60, 60_000)).ok) return { success: false, error: "Too many uploads at once. Wait a minute." };
    const data = signFileUpload(session.user.orgId);
    if (!data) return { success: false, error: "File uploads aren't set up yet: an admin needs to add the Cloudinary keys." };
    return { success: true, data };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("attachment.sign_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Couldn't start the upload" };
  }
}

const addSchema = z.object({
  ticketId: z.string().cuid(),
  name: z.string().trim().min(1).max(200),
  url: z.string().url().max(1000),
  publicId: z.string().min(1).max(400),
  resourceType: z.enum(["image", "raw"]),
  bytes: z.number().int().min(1).max(ATTACHMENT_MAX_BYTES),
  contentType: z.string().max(120).nullable().optional(),
});

export type AttachmentRow = { id: string; name: string; url: string; bytes: number; contentType: string | null; resourceType: string; createdAt: Date; uploader: { id: string; displayName: string } };

/** Records an uploaded file on the issue (only files in the company's own Cloudinary folder). */
export async function addAttachment(input: z.input<typeof addSchema>): Promise<Result<AttachmentRow>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const parsed = addSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: "That upload didn't finish. Try again." };
    const { ticketId, name, url, publicId, resourceType, bytes, contentType } = parsed.data;
    await assertTicketAccess(viewerOf(session.user), ticketId);
    const c = cloudinary();
    if (!c || !isOwnAttachment({ url, publicId, resourceType }, c.cloudName, session.user.orgId)) {
      log.warn("attachment.foreign_upload", { userId: session.user.id, ticketId: logId(ticketId) });
      return { success: false, error: "That file wasn't uploaded through IFlow" };
    }
    if ((await prisma.attachment.count({ where: { ticketId } })) >= ATTACHMENTS_PER_ISSUE) {
      return { success: false, error: `An issue can have at most ${ATTACHMENTS_PER_ISSUE} attachments` };
    }
    const row = await prisma.$transaction(async (tx) => {
      const a = await tx.attachment.create({
        data: { ticketId, uploaderId: session.user.id, name, url, publicId, resourceType, bytes, contentType: contentType || null },
        select: { id: true, name: true, url: true, bytes: true, contentType: true, resourceType: true, createdAt: true, uploader: { select: { id: true, displayName: true } } },
      });
      await tx.ticket.update({ where: { id: ticketId }, data: { lastActivityAt: new Date() } });
      await logActivity(tx, { ticketId, userId: session.user.id, action: "ATTACHMENT_ADDED", toValue: name });
      return a;
    });
    return { success: true, data: row };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("attachment.add_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Couldn't attach the file" };
  }
}

/** Removes an attachment: whoever added it, an admin or a manager. The file is deleted too. */
export async function deleteAttachment(input: { attachmentId: string }): Promise<Result<{ id: string }>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const id = z.string().cuid().safeParse(input?.attachmentId);
    if (!id.success) return { success: false, error: "Attachment not found" };
    const row = await prisma.attachment.findUnique({ where: { id: id.data }, select: { id: true, ticketId: true, uploaderId: true, name: true, publicId: true, resourceType: true } });
    if (!row) return { success: true, data: { id: id.data } };
    await assertTicketAccess(viewerOf(session.user), row.ticketId);
    if (row.uploaderId !== session.user.id && session.user.role === "MEMBER") {
      return { success: false, error: "Only the person who added it, an admin or a manager can remove it" };
    }
    await prisma.$transaction(async (tx) => {
      await tx.attachment.delete({ where: { id: row.id } });
      await logActivity(tx, { ticketId: row.ticketId, userId: session.user.id, action: "ATTACHMENT_REMOVED", fromValue: row.name });
    });
    await destroyFile(row.publicId, row.resourceType);
    return { success: true, data: { id: row.id } };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("attachment.delete_failed", { error, attachmentId: logId(input?.attachmentId) });
    return { success: false, error: "Couldn't remove the attachment" };
  }
}
