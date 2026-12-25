"use server";

/**
 * Docs: pages written in IFlow, links to Google Docs or Microsoft 365, and uploaded files, in one
 * tree per project. Everyone in the company can read and edit them; deleting is for whoever added
 * the document, Admins and Managers.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { toolRefusal } from "@/lib/authz/tools";
import { ATTACHMENT_MAX_BYTES, isOwnAttachment } from "@/lib/attachments";
import { cloudinary, destroyFile, signFileUpload, type FileSignature } from "@/lib/cloudinary";
import { DOC_ICONS, MAX_DOC_CONTENT, MAX_DOC_TITLE, moveProblem, normalizeDocUrl } from "@/lib/docs/rules";
import { DOC_TEMPLATES } from "@/lib/docs/templates";
import { rateLimit } from "@/lib/rate-limit";
import { realtimeConfigured } from "@/lib/realtime-token";
import { idSchema } from "@/lib/validators";
import { log, logId } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };
const UNAUTHORIZED = { success: false as const, error: "Unauthorized" };
const NOT_FOUND = { success: false as const, error: "Document not found" };
const fail = (error: unknown, event: string, message: string, id?: unknown) => {
  log.error(event, { error, docId: logId(id) });
  return { success: false as const, error: message };
};

const title = z.string().trim().min(1, "Give it a title").max(MAX_DOC_TITLE, `Titles can be at most ${MAX_DOC_TITLE} characters`);
const place = { projectId: idSchema, parentId: idSchema.nullish() };
const firstError = (e: z.ZodError) => ({ success: false as const, error: e.errors[0]?.message ?? "Invalid input" });

/** The signed-in person, if they haven't added too many documents this hour. */
async function creator() {
  const session = await auth();
  if (!session?.user?.id) return UNAUTHORIZED;
  const off = toolRefusal(session.user, "docs");
  if (off) return off;
  if (!(await rateLimit(`docs:create:${session.user.id}`, 120, 60 * 60_000)).ok) return { success: false as const, error: "Too many new documents in an hour. Try again later." };
  return { success: true as const, user: session.user };
}

/** Why a new document can't go there, or null. */
async function placeProblem(projectId: string, parentId?: string | null): Promise<string | null> {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
  if (!project) return "Project not found";
  if (!parentId) return null;
  const docs = await prisma.notebook.findMany({ where: { projectId }, select: { id: true, parentId: true, title: true } });
  return moveProblem(docs, null, parentId);
}

const pageSchema = z.object({
  ...place,
  title: title.optional(),
  templateId: z.string().max(40).optional(),
  /** The text of an imported Word file. The editor keeps only what it knows, so nothing else survives. */
  html: z.string().max(MAX_DOC_CONTENT, "That document is too long for one page. Split it, or keep it as a file.").optional(),
});

/** A page written in IFlow: blank, from a template or from an imported file. */
export async function createPage(input: z.input<typeof pageSchema>): Promise<Result<{ id: string }>> {
  try {
    const who = await creator();
    if (!who.success) return who;
    const parsed = pageSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const { projectId, parentId, templateId, html } = parsed.data;
    const problem = await placeProblem(projectId, parentId);
    if (problem) return { success: false, error: problem };
    const template = DOC_TEMPLATES.find((t) => t.id === templateId);
    const doc = await prisma.notebook.create({
      data: {
        title: parsed.data.title ?? template?.title ?? "Untitled",
        icon: template?.icon ?? null,
        content: html ?? template?.html ?? "",
        projectId,
        parentId: parentId ?? null,
        createdById: who.user.id,
        updatedById: who.user.id,
      },
      select: { id: true },
    });
    return { success: true, data: doc };
  } catch (error) {
    return fail(error, "docs.create_failed", "Couldn't create the page. Please try again.");
  }
}

const linkSchema = z.object({ ...place, title, url: z.string().max(2000) });

/** A document that lives in Google Docs, Microsoft 365 or anywhere else on the web. */
export async function addDocLink(input: z.input<typeof linkSchema>): Promise<Result<{ id: string }>> {
  try {
    const who = await creator();
    if (!who.success) return who;
    const parsed = linkSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const url = normalizeDocUrl(parsed.data.url);
    if (!url) return { success: false, error: "Paste the document's web address, starting with https://" };
    const { projectId, parentId } = parsed.data;
    const problem = await placeProblem(projectId, parentId);
    if (problem) return { success: false, error: problem };
    const doc = await prisma.notebook.create({
      data: { kind: "LINK", title: parsed.data.title, url, projectId, parentId: parentId ?? null, createdById: who.user.id, updatedById: who.user.id },
      select: { id: true },
    });
    return { success: true, data: doc };
  } catch (error) {
    return fail(error, "docs.link_failed", "Couldn't add the link. Please try again.");
  }
}

/** For uploading a file straight to the company's Cloudinary folder. */
export async function getDocUploadSignature(): Promise<Result<FileSignature>> {
  const session = await auth();
  if (!session?.user?.id) return UNAUTHORIZED;
  const off = toolRefusal(session.user, "docs");
  if (off) return off;
  if (!(await rateLimit(`attach-sign:user:${session.user.id}`, 60, 60_000)).ok) return { success: false, error: "Too many uploads at once. Wait a minute." };
  const data = signFileUpload(session.user.orgId);
  return data ? { success: true, data } : { success: false, error: "File uploads aren't set up yet: an admin needs to add the Cloudinary keys." };
}

const fileSchema = z.object({
  ...place,
  title,
  url: z.string().url().max(1000),
  publicId: z.string().min(1).max(400),
  resourceType: z.enum(["image", "raw"]),
  bytes: z.number().int().min(1).max(ATTACHMENT_MAX_BYTES),
});

/** Records an uploaded file (only files in the company's own Cloudinary folder). */
export async function addDocFile(input: z.input<typeof fileSchema>): Promise<Result<{ id: string }>> {
  try {
    const who = await creator();
    if (!who.success) return who;
    const parsed = fileSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: "That upload didn't finish. Try again." };
    const { projectId, parentId, title: name, url, publicId, resourceType, bytes } = parsed.data;
    const c = cloudinary();
    if (!c || !isOwnAttachment({ url, publicId, resourceType }, c.cloudName, who.user.orgId)) {
      log.warn("docs.foreign_upload", { userId: who.user.id });
      return { success: false, error: "That file wasn't uploaded through IFlow" };
    }
    const problem = await placeProblem(projectId, parentId);
    if (problem) return { success: false, error: problem };
    const doc = await prisma.notebook.create({
      data: { kind: "FILE", title: name, url, publicId, resourceType, bytes, projectId, parentId: parentId ?? null, createdById: who.user.id, updatedById: who.user.id },
      select: { id: true },
    });
    return { success: true, data: doc };
  } catch (error) {
    return fail(error, "docs.file_failed", "Couldn't add the file. Please try again.");
  }
}

const updateSchema = z.object({
  id: idSchema,
  title: title.optional(),
  icon: z.enum(DOC_ICONS).nullable().optional(),
  parentId: idSchema.nullable().optional(),
  url: z.string().max(2000).optional(),
});

/** Rename, change the icon, move under another page, or change where a link points. */
export async function updateDoc(input: z.input<typeof updateSchema>): Promise<Result<{ id: string }>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return UNAUTHORIZED;
    const off = toolRefusal(session.user, "docs");
    if (off) return off;
    const parsed = updateSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const { id, parentId, icon } = parsed.data;
    const doc = await prisma.notebook.findUnique({ where: { id }, select: { kind: true, projectId: true } });
    if (!doc) return NOT_FOUND;
    if (parentId) {
      const docs = await prisma.notebook.findMany({ where: { projectId: doc.projectId }, select: { id: true, parentId: true, title: true } });
      const problem = moveProblem(docs, id, parentId);
      if (problem) return { success: false, error: problem };
    }
    let url: string | undefined;
    if (parsed.data.url !== undefined) {
      if (doc.kind !== "LINK") return { success: false, error: "Only links have an address" };
      const clean = normalizeDocUrl(parsed.data.url);
      if (!clean) return { success: false, error: "Paste the document's web address, starting with https://" };
      url = clean;
    }
    await prisma.notebook.update({ where: { id }, data: { title: parsed.data.title, icon, parentId, url, updatedById: session.user.id } });
    return { success: true, data: { id } };
  } catch (error) {
    return fail(error, "docs.update_failed", "Couldn't save the change. Please try again.", input?.id);
  }
}

/** Pages under a deleted one move up a level; an uploaded file is deleted from storage too. */
export async function deleteDoc(input: { id: string }): Promise<Result<{ id: string }>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return UNAUTHORIZED;
    const off = toolRefusal(session.user, "docs");
    if (off) return off;
    const id = idSchema.safeParse(input?.id);
    if (!id.success) return NOT_FOUND;
    const doc = await prisma.notebook.findUnique({ where: { id: id.data }, select: { createdById: true, parentId: true, publicId: true, resourceType: true } });
    if (!doc) return NOT_FOUND;
    if (doc.createdById !== session.user.id && session.user.role === "MEMBER") {
      return { success: false, error: "Only the person who added it, an admin or a manager can delete it" };
    }
    await prisma.$transaction(async (tx) => {
      await tx.notebook.updateMany({ where: { parentId: id.data }, data: { parentId: doc.parentId } });
      await tx.notebook.delete({ where: { id: id.data } });
    });
    if (doc.publicId && doc.resourceType) await destroyFile(doc.publicId, doc.resourceType);
    return { success: true, data: { id: id.data } };
  } catch (error) {
    return fail(error, "docs.delete_failed", "Couldn't delete it. Please try again.", input?.id);
  }
}

/* ─────────────────────────── content and versions ─────────────────────────── */

/** While someone keeps editing, the page is kept as it was about this often. */
const VERSION_EVERY_MS = 10 * 60_000;
const VERSIONS_KEPT = 30;

async function keepVersion(doc: { id: string; title: string; content: string | null; updatedById: string | null; createdById: string }, force = false) {
  if (!doc.content) return;
  const last = await prisma.docVersion.findFirst({ where: { notebookId: doc.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true, content: true } });
  if (last?.content === doc.content) return;
  if (!force && last && Date.now() - last.createdAt.getTime() < VERSION_EVERY_MS) return;
  await prisma.docVersion.create({ data: { notebookId: doc.id, title: doc.title, content: doc.content, editedById: doc.updatedById ?? doc.createdById } });
  const old = await prisma.docVersion.findMany({ where: { notebookId: doc.id }, orderBy: { createdAt: "desc" }, skip: VERSIONS_KEPT, select: { id: true } });
  if (old.length) await prisma.docVersion.deleteMany({ where: { id: { in: old.map((v) => v.id) } } });
}

const versionSource = { id: true, title: true, content: true, updatedById: true, createdById: true } as const;

/**
 * Saves the HTML copy of a page (everyone may edit).
 *
 * The live-editing state (`ydoc`) is cleared only when this server has no realtime service
 * configured: then edits really happen without it and the next live session must start from
 * this HTML. The server decides, never the browser (a stale tab could otherwise wipe
 * everyone's live state).
 */
export async function saveDocContent(input: { id: string; content: string }): Promise<Result<null>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return UNAUTHORIZED;
    const off = toolRefusal(session.user, "docs");
    if (off) return off;
    if (!idSchema.safeParse(input?.id).success) return NOT_FOUND;
    const { id, content } = input;
    if (typeof content !== "string" || content.length > MAX_DOC_CONTENT) return { success: false, error: "This page is too long. Move part of it to another page." };
    const doc = await prisma.notebook.findFirst({ where: { id, kind: "PAGE" }, select: versionSource });
    if (!doc) return NOT_FOUND;
    if (doc.content === content) return { success: true, data: null };
    // History is a convenience: a problem with it must never stop the save.
    await keepVersion(doc).catch((error) => log.error("docs.version_failed", { error, docId: id }));
    const data = { content, updatedById: session.user.id };
    await prisma.notebook.updateMany({ where: { id }, data: realtimeConfigured() ? data : { ...data, ydoc: null } });
    return { success: true, data: null };
  } catch (error) {
    return fail(error, "docs.save_failed", "Couldn't save the page. Please try again.", input?.id);
  }
}

/** The page as saved now. */
export async function getDocContent(input: { id: string }): Promise<Result<{ content: string }>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return UNAUTHORIZED;
    const off = toolRefusal(session.user, "docs");
    if (off) return off;
    if (!idSchema.safeParse(input?.id).success) return NOT_FOUND;
    const doc = await prisma.notebook.findFirst({ where: { id: input.id, kind: "PAGE" }, select: { content: true } });
    return doc ? { success: true, data: { content: doc.content ?? "" } } : NOT_FOUND;
  } catch (error) {
    return fail(error, "docs.load_failed", "Couldn't load the page", input?.id);
  }
}

export type DocVersionRow = { id: string; title: string; createdAt: Date; editedBy: { displayName: string } | null };

export async function listDocVersions(input: { id: string }): Promise<Result<DocVersionRow[]>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return UNAUTHORIZED;
    const off = toolRefusal(session.user, "docs");
    if (off) return off;
    if (!idSchema.safeParse(input?.id).success) return NOT_FOUND;
    const data = await prisma.docVersion.findMany({
      where: { notebookId: input.id },
      orderBy: { createdAt: "desc" },
      take: VERSIONS_KEPT,
      select: { id: true, title: true, createdAt: true, editedBy: { select: { displayName: true } } },
    });
    return { success: true, data };
  } catch (error) {
    return fail(error, "docs.versions_failed", "Couldn't load the history", input?.id);
  }
}

export async function getDocVersion(input: { versionId: string }): Promise<Result<{ content: string }>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return UNAUTHORIZED;
    const off = toolRefusal(session.user, "docs");
    if (off) return off;
    if (!idSchema.safeParse(input?.versionId).success) return { success: false, error: "Version not found" };
    const data = await prisma.docVersion.findUnique({ where: { id: input.versionId }, select: { content: true } });
    return data ? { success: true, data } : { success: false, error: "Version not found" };
  } catch (error) {
    return fail(error, "docs.version_load_failed", "Couldn't load that version");
  }
}

/** Keeps the page as it is now, before an older version replaces it in the editor. */
export async function keepCurrentVersion(input: { id: string }): Promise<Result<null>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return UNAUTHORIZED;
    const off = toolRefusal(session.user, "docs");
    if (off) return off;
    if (!idSchema.safeParse(input?.id).success) return NOT_FOUND;
    const doc = await prisma.notebook.findFirst({ where: { id: input.id, kind: "PAGE" }, select: versionSource });
    if (!doc) return NOT_FOUND;
    await keepVersion(doc, true);
    return { success: true, data: null };
  } catch (error) {
    return fail(error, "docs.version_keep_failed", "Couldn't keep the current version, so nothing was changed", input?.id);
  }
}
