"use server";

import { auth } from "@/lib/auth";
import { toolRefusal } from "@/lib/authz/tools";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { isId } from "@/lib/validators";
import { fetchGithubOverview, GithubError, parseRepo, type GithubErrorCode, type GithubOverview } from "@/lib/github";
import { log, logId } from "@/lib/log";

type GithubResult = { success: true; data: GithubOverview } | { success: false; error: string; code?: GithubErrorCode };

/**
 * GitHub overview for a project's repository (BE-31). The repo comes from the
 * project (set by an admin), never from the browser, so this can't be used to
 * proxy arbitrary GitHub requests. Cached on the server for 10 minutes.
 */
export async function getGithubOverview(input: { projectId: string }): Promise<GithubResult> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const off = toolRefusal(session.user, "github");
    if (off) return off;
    if (!isId(input?.projectId)) return { success: false, error: "Project not found" };
    if (!(await rateLimit(`github:user:${session.user.id}`, 20, 60_000)).ok) {
      return { success: false, error: "Too many refreshes. Wait a minute.", code: "rate_limited" };
    }
    const project = await prisma.project.findUnique({ where: { id: input.projectId }, select: { githubRepo: true } });
    if (!project) return { success: false, error: "Project not found" };
    const repo = parseRepo(project.githubRepo);
    if (!repo) return { success: false, error: "No GitHub repository is set for this project.", code: "not_configured" };
    return { success: true, data: await fetchGithubOverview(repo) };
  } catch (e) {
    if (e instanceof GithubError) return { success: false, error: e.message, code: e.code };
    log.error("github.overview_failed", { error: e, projectId: logId(input?.projectId) });
    return { success: false, error: "Couldn't load GitHub data", code: "unavailable" };
  }
}
