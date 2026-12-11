"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { NOTEBOOK_PUBLIC_SELECT } from "@/lib/wiki";
import { realtimeConfigured } from "@/lib/realtime-token";
import { idSchema } from "@/lib/validators";
import { log, logId } from "@/lib/log";
const MAX_CONTENT_CHARS = 500_000;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function createNotebook(projectId: string, title: string) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { success: false, error: "Unauthorized" };
    }

    if (!idSchema.safeParse(projectId).success) return { success: false, error: "Project not found" };
    const cleanTitle = typeof title === "string" ? title.trim().slice(0, 100) : "";
    if (!cleanTitle) {
      return { success: false, error: "Notebook name is required" };
    }

    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
    if (!project) return { success: false, error: "Project not found" };

    const notebook = await prisma.notebook.create({
      data: {
        title: cleanTitle,
        projectId,
        content: `<h1>${escapeHtml(cleanTitle)}</h1><p></p>`,
        createdById: session.user.id,
      },
      select: NOTEBOOK_PUBLIC_SELECT,
    });

    return { success: true, notebook };
  } catch (error) {
    log.error("wiki.notebook_create_failed", { error, projectId: logId(projectId) });
    return { success: false, error: "Couldn't create the notebook. Please try again." };
  }
}

/** Only the person who created a notebook, or an Admin/Manager, may delete it. */
export async function deleteNotebook(notebookId: string) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { success: false, error: "Unauthorized" };
    }
    if (!idSchema.safeParse(notebookId).success) return { success: false, error: "Notebook not found" };

    const notebook = await prisma.notebook.findUnique({ where: { id: notebookId }, select: { createdById: true } });
    if (!notebook) return { success: false, error: "Notebook not found" };
    const canDelete =
      notebook.createdById === session.user.id || session.user.role === "ADMIN" || session.user.role === "MANAGER";
    if (!canDelete) {
      return { success: false, error: "Only the person who created this notebook, or an admin or manager, can delete it" };
    }

    await prisma.notebook.delete({
      where: { id: notebookId },
    });

    return { success: true };
  } catch (error) {
    log.error("wiki.notebook_delete_failed", { error, notebookId: logId(notebookId) });
    return { success: false, error: "Couldn't delete the notebook. Please try again." };
  }
}

/**
 * Saves the HTML copy of a notebook (every team member may edit the wiki).
 *
 * The live-editing state (`ydoc`) is cleared only when this server has no realtime service
 * configured: then edits really happen without it and the next live session must start from
 * this HTML. The server decides; `opts.live` from the browser is accepted for compatibility
 * but no longer trusted (a stale tab could otherwise wipe everyone's live state).
 */
export async function updateNotebookContent(notebookId: string, content: string, _opts?: { live?: boolean }) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { success: false, error: "Unauthorized" };
    }
    if (!idSchema.safeParse(notebookId).success) return { success: false, error: "Notebook not found" };

    if (typeof content !== "string" || content.length > MAX_CONTENT_CHARS) {
      return { success: false, error: "Content is too large" };
    }

    const res = await prisma.notebook.updateMany({
      where: { id: notebookId },
      data: realtimeConfigured() ? { content } : { content, ydoc: null },
    });
    if (res.count === 0) return { success: false, error: "Notebook not found" };

    return { success: true };
  } catch (error) {
    log.error("wiki.save_failed", { error, notebookId: logId(notebookId) });
    return { success: false, error: "Couldn't save the notebook. Please try again." };
  }
}
