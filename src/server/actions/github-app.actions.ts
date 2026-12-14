"use server";

/** Admin → GitHub: disconnect an account, or load recent pull requests and branches again. */
import { auth } from "@/lib/auth";
import { prisma, withOrg } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { isId } from "@/lib/validators";
import { rateLimit } from "@/lib/rate-limit";
import { deleteInstallation, githubAppConfig } from "@/lib/github-app/client";
import { backfillInstallation } from "@/lib/github-app/backfill";
import { log, logId } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };

async function admin() {
  const session = await auth();
  if (!session?.user?.id || session.user.role !== "ADMIN") return null;
  return session;
}

/**
 * Disconnects a GitHub account: removes the IFlow app from it on GitHub (best effort; an admin
 * can also remove it there) and forgets its pull requests, branches and commits in IFlow.
 */
export async function disconnectGithub(input: { id: string }): Promise<Result<void>> {
  const session = await admin();
  if (!session) return { success: false, error: "Only admins can disconnect GitHub" };
  if (!isId(input?.id)) return { success: false, error: "Not found" };
  try {
    const inst = await prisma.githubInstallation.findUnique({ where: { id: input.id }, select: { id: true, installationId: true, accountLogin: true } });
    if (!inst) return { success: false, error: "Not found" };
    const cfg = githubAppConfig();
    if (cfg) {
      await deleteInstallation(cfg, inst.installationId).catch((error) => log.warn("github.uninstall_failed", { error, installation: logId(inst.id) }));
    }
    await prisma.githubInstallation.delete({ where: { id: inst.id } });
    await audit({ actorId: session.user.id, action: "github.disconnected", targetType: "GithubInstallation", targetId: inst.id, meta: { account: inst.accountLogin } });
    return { success: true, data: undefined };
  } catch (error) {
    log.error("github.disconnect_failed", { error });
    return { success: false, error: "Couldn't disconnect GitHub" };
  }
}

export async function syncGithub(input: { id: string }): Promise<Result<{ repos: number; items: number }>> {
  const session = await admin();
  if (!session) return { success: false, error: "Only admins can sync GitHub" };
  if (!isId(input?.id)) return { success: false, error: "Not found" };
  const cfg = githubAppConfig();
  if (!cfg) return { success: false, error: "GitHub isn't set up on this server" };
  if (!(await rateLimit(`github-sync:${session.user.orgId}`, 3, 10 * 60_000)).ok) {
    return { success: false, error: "Synced a moment ago. Try again in a few minutes." };
  }
  try {
    const inst = await prisma.githubInstallation.findUnique({ where: { id: input.id }, select: { id: true, installationId: true } });
    if (!inst) return { success: false, error: "Not found" };
    const r = await withOrg(session.user.orgId, () => backfillInstallation(cfg, inst));
    return { success: true, data: r };
  } catch (error) {
    log.error("github.sync_failed", { error });
    return { success: false, error: "Couldn't reach GitHub. Try again later." };
  }
}
