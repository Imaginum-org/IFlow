"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { NOTEBOOK_PUBLIC_SELECT } from "@/lib/wiki";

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

    const cleanTitle = title.trim().slice(0, 100);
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
  } catch (error: any) {
    console.error("Error creating notebook:", error);
    return { success: false, error: error.message };
  }
}

export async function deleteNotebook(notebookId: string) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { success: false, error: "Unauthorized" };
    }

    await prisma.notebook.delete({
      where: { id: notebookId },
    });

    return { success: true };
  } catch (error: any) {
    console.error("Error deleting notebook:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Saves the HTML copy of a notebook. `live: false` means the page was edited without the realtime
 * service: the stored live-editing state is then out of date, so it is cleared and the next live
 * session starts again from this HTML.
 */
export async function updateNotebookContent(notebookId: string, content: string, opts?: { live?: boolean }) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return { success: false, error: "Unauthorized" };
    }

    if (typeof content !== "string" || content.length > 500000) {
      return { success: false, error: "Content is too large" };
    }

    await prisma.notebook.update({
      where: { id: notebookId },
      data: opts?.live === false ? { content, ydoc: null } : { content },
    });

    return { success: true };
  } catch (error: any) {
    console.error("Error updating notebook content:", error);
    return { success: false, error: error.message };
  }
}
