"use server";

/**
 * File attachments on issues. The browser uploads straight to Cloudinary with a short-lived
 * signature (the file never passes through our server, and the secret never leaves it); the
 * issue then records the file. Removing an attachment also deletes the file from Cloudinary.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activity";
import { assertTicketAccess, BoardAccessError, viewerOf } from "@/lib/authz/boards";
import { ATTACHMENT_FORMATS, ATTACHMENT_MAX_BYTES, ATTACHMENTS_PER_ISSUE, attachmentFolder, isOwnAttachment } from "@/lib/attachments";
import { rateLimit } from "@/lib/rate-limit";
import { log, logId } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };

function cloudinary() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  return cloudName && apiKey && apiSecret ? { cloudName, apiKey, apiSecret } : null;
}

const sign = (params: string, secret: string) => createHash("sha1").update(params + secret).digest("hex");

export type AttachmentSignature = { cloudName: string; apiKey: string; timestamp: number; signature: string; folder: string; allowedFormats: string };

/** A signature for uploading files to this issue's company folder (needs access to the issue). */
export async function getAttachmentUploadSignature(input: { ticketId: string }): Promise<Result<AttachmentSignature>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Sign in to attach files" };
    const ticketId = z.string().cuid().safeParse(input?.ticketId);
    if (!ticketId.success) return { success: false, error: "Issue not found" };
    await assertTicketAccess(viewerOf(session.user), ticketId.data);
    const c = cloudinary();
    if (!c) return { success: false, error: "File uploads aren't set up yet: an admin needs to add the Cloudinary keys." };
    if (!(await rateLimit(`attach-sign:user:${session.user.id}`, 60, 60_000)).ok) return { success: false, error: "Too many uploads at once. Wait a minute." };
    const folder = attachmentFolder(session.user.orgId);
    const timestamp = Math.floor(Date.now() / 1000);
    // Cloudinary signs the alphabetically sorted parameters (not file, api_key or resource_type).
    const signature = sign(`allowed_formats=${ATTACHMENT_FORMATS}&folder=${folder}&timestamp=${timestamp}`, c.apiSecret);
    return { success: true, data: { cloudName: c.cloudName, apiKey: c.apiKey, timestamp, signature, folder, allowedFormats: ATTACHMENT_FORMATS } };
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

/** Best effort: a file left behind in Cloudinary is only storage, never visible in IFlow. */
async function destroyFile(publicId: string, resourceType: string) {
  const c = cloudinary();
  if (!c) return;
  try {
    const timestamp = Math.floor(Date.now() / 1000);
    const body = new URLSearchParams({ public_id: publicId, timestamp: String(timestamp), api_key: c.apiKey, signature: sign(`public_id=${publicId}&timestamp=${timestamp}`, c.apiSecret) });
    const res = await fetch(`https://api.cloudinary.com/v1_1/${c.cloudName}/${resourceType === "image" ? "image" : "raw"}/destroy`, { method: "POST", body, signal: AbortSignal.timeout(8000) });
    if (!res.ok) log.warn("attachment.destroy_failed", { status: res.status });
  } catch (error) {
    log.warn("attachment.destroy_failed", { error });
  }
}
