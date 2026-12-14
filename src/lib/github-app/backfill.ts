/**
 * Loads what already exists on GitHub when a company connects (and on "Sync now"): recent pull
 * requests (50 per repository, newest first) and branches whose names mention issue keys, in up
 * to 30 repositories. Older commits are not loaded; new ones arrive by webhook. Runs inside
 * withOrg(orgId).
 */
import { prisma } from "@/lib/prisma";
import { log, logId } from "@/lib/log";
import { installationToken, listBranches, listInstallationRepos, listRecentPulls, type GithubAppConfig } from "./client";
import { keysInBranch, keysOfPullRequest } from "./keys";
import { resolveKeys, upsertItem } from "./sync";

export async function backfillInstallation(cfg: GithubAppConfig, inst: { id: string; installationId: string }): Promise<{ repos: number; items: number }> {
  const token = await installationToken(cfg, inst.installationId);
  const repos = await listInstallationRepos(token);
  let items = 0;
  for (const repo of repos) {
    try {
      for (const pr of await listRecentPulls(token, repo.fullName)) {
        const keys = keysOfPullRequest(pr.title, pr.head?.ref);
        if (!keys.length) continue;
        const ids = [...new Set((await resolveKeys(keys)).values())];
        const saved = await upsertItem(
          {
            installationId: inst.id,
            kind: "PULL_REQUEST",
            repo: repo.fullName,
            ref: String(pr.number),
            title: pr.title,
            url: pr.html_url,
            state: pr.merged_at ? "MERGED" : pr.state === "closed" ? "CLOSED" : pr.draft ? "DRAFT" : "OPEN",
            author: pr.user?.login ?? null,
            branch: pr.head?.ref ?? null,
            happenedAt: new Date(pr.merged_at ?? pr.closed_at ?? pr.updated_at),
          },
          ids,
        );
        if (saved) items++;
      }
      for (const b of await listBranches(token, repo.fullName)) {
        const keys = keysInBranch(b.name);
        if (!keys.length) continue;
        const ids = [...new Set((await resolveKeys(keys)).values())];
        const saved = await upsertItem(
          {
            installationId: inst.id,
            kind: "BRANCH",
            repo: repo.fullName,
            ref: b.name,
            title: b.name,
            url: `${repo.htmlUrl}/tree/${b.name.split("/").map(encodeURIComponent).join("/")}`,
            happenedAt: new Date(),
          },
          ids,
        );
        if (saved) items++;
      }
    } catch (error) {
      // One repository failing (archived, no access any more) doesn't stop the others.
      log.warn("github.backfill_repo_failed", { error, installation: logId(inst.id) });
    }
  }
  await prisma.githubInstallation.update({ where: { id: inst.id }, data: { lastSyncedAt: new Date() } });
  return { repos: repos.length, items };
}
