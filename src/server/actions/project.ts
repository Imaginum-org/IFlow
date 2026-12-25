"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { isId } from "@/lib/validators";
import { revalidateProjectsCache, revalidateBoardsCache } from "@/lib/cached";
import { log } from "@/lib/log";
import { audit } from "@/lib/audit";

export async function deleteProject(projectId: string) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return { success: false, error: "Unauthorized" };
  }

  if (!isId(projectId)) return { success: false, error: "Project not found" };

  try {
    const [project, total] = await Promise.all([
      prisma.project.findUnique({ where: { id: projectId }, select: { name: true } }),
      prisma.project.count(),
    ]);
    if (!project) return { success: false, error: "Project not found" };
    // The app needs at least one project to show boards, the wiki and environments.
    if (total <= 1) {
      return { success: false, error: "You can't delete your only project. Create another project first, then delete this one." };
    }

    // Ticket.board / Ticket.column have no DB-level cascade, so delete the
    // project's tickets first (comments, activity, assignees cascade from Ticket).
    const boards = await prisma.board.findMany({
      where: { projectId },
      select: { id: true },
    });
    const [issues] = await prisma.$transaction([
      prisma.ticket.deleteMany({ where: { boardId: { in: boards.map((b) => b.id) } } }),
      prisma.project.delete({ where: { id: projectId } }),
    ]);
    await audit({ actorId: session.user.id, action: "project.deleted", targetType: "Project", targetId: projectId, meta: { name: project.name, boards: boards.length, issues: issues.count } });
    await revalidateProjectsCache();
    await revalidateBoardsCache();
    return { success: true };
  } catch (error: any) {
    log.error("project.delete_failed", { error, projectId });
    return { success: false, error: "Failed to delete project" };
  }
}
