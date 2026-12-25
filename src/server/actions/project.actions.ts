"use server";

import { revalidatePath } from "next/cache";
import { parseRepo } from "@/lib/github";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { Role } from "@prisma/client";
import type { Project } from "@prisma/client";
import { revalidateProjectsCache, revalidateBoardsCache } from "@/lib/cached";
import { DEFAULT_COLUMNS } from "@/lib/columns";
import { isId, updateProjectSchema } from "@/lib/validators";
import { log, logId } from "@/lib/log";
import { audit } from "@/lib/audit";
import { peopleForNewBoard } from "@/lib/default-access-db";

type Result<T> = { success: true; data: T } | { success: false; error: string };

function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || `project-${Date.now()}`;
}

export async function createProject(data: { name: string; description?: string }): Promise<Result<Project>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    if (session.user.role !== Role.ADMIN) return { success: false, error: "Admin only" };

    const name = data.name?.trim();
    if (!name) return { success: false, error: "Project name is required" };

    let slug = slugify(name);
    // Slugs are unique per organization; the scoped client only searches this one.
    const existing = await prisma.project.findFirst({ where: { slug }, select: { id: true } });
    if (existing) slug = `${slug}-${Date.now()}`;

    // The first board opens to the people the company's default board access gives a General
    // board to (Admin → Default board access); admins adjust it in People → Manage access.
    const everyone = await peopleForNewBoard(prisma, session.user.orgId, "GENERAL");

    // One board to start, named after the project, with the standard columns (the same
    // ones a new workspace and a new board get). Its key comes from the name: "Website
    // relaunch" → WR-1, WR-2… (database trigger board_key, M1 migration). More boards
    // are added from the sidebar.
    const project = await prisma.project.create({
      data: {
        name,
        description: data.description?.trim() || undefined,
        slug,
        boards: {
          create: [
            {
              name: `${name.slice(0, 44)} board`,
              slug: `${slug}-board`,
              department: "GENERAL",
              columns: { create: DEFAULT_COLUMNS.map((c) => ({ ...c })) },
              members: { connect: everyone },
            },
          ],
        },
      },
    });

    await audit({ actorId: session.user.id, action: "project.created", targetType: "Project", targetId: project.id, meta: { name: project.name } });
    revalidatePath("/");
    await revalidateProjectsCache();
    await revalidateBoardsCache();
    return { success: true, data: project };
  } catch (error) {
    log.error("project.create_failed", { error });
    return { success: false, error: "Failed to create project" };
  }
}

export async function updateGithubRepo(projectId: string, githubRepo: string | null): Promise<Result<Project>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    if (session.user.role !== Role.ADMIN) return { success: false, error: "Admin only" };
    if (!isId(projectId)) return { success: false, error: "Project not found" };
    if (githubRepo !== null && typeof githubRepo !== "string") return { success: false, error: "Repo must look like owner/name" };

    if (githubRepo !== null) {
      const repo = githubRepo.trim();
      if (repo && !parseRepo(repo)) {
        return { success: false, error: "Repo must look like owner/name" };
      }
      githubRepo = repo || null;
    }

    const project = await prisma.project.update({
      where: { id: projectId },
      data: { githubRepo },
    });
    await audit({ actorId: session.user.id, action: "project.github_repo_changed", targetType: "Project", targetId: projectId, meta: { name: project.name, repo: githubRepo } });
    revalidatePath("/github");
    await revalidateProjectsCache();
    return { success: true, data: project };
  } catch (error: any) {
    log.error("project.github_repo_update_failed", { error, projectId: logId(projectId) });
    return { success: false, error: "Failed to update repository" };
  }
}

/** Rename a project or change its description (Admins). Boards and their keys stay as they are. */
export async function updateProject(input: { projectId: string; name: string; description?: string }): Promise<Result<Project>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    if (session.user.role !== Role.ADMIN) return { success: false, error: "Admin only" };
    const parsed = updateProjectSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { projectId, name, description } = parsed.data;

    const found = await prisma.project.findFirst({ where: { id: projectId }, select: { name: true } });
    if (!found) return { success: false, error: "Project not found" };
    const project = await prisma.project.update({
      where: { id: projectId },
      data: { name, ...(description !== undefined ? { description: description || null } : {}) },
    });
    if (found.name !== name) {
      await audit({ actorId: session.user.id, action: "project.renamed", targetType: "Project", targetId: projectId, meta: { from: found.name, to: name } });
    }
    revalidatePath("/", "layout");
    await revalidateProjectsCache();
    return { success: true, data: project };
  } catch (error) {
    log.error("project.update_failed", { error, projectId: logId(input?.projectId) });
    return { success: false, error: "Failed to update project" };
  }
}
