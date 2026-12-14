/**
 * An issue's "Development" panel (like Jira's): the pull requests, branches and commits that
 * mention it. Only for people who can open the issue (the caller checks).
 */
import { prisma } from "@/lib/prisma";

export type DevItem = {
  id: string;
  repo: string;
  ref: string;
  title: string;
  url: string;
  state: "OPEN" | "DRAFT" | "MERGED" | "CLOSED" | null;
  author: string | null;
  happenedAt: string;
};
export type IssueDevelopment = {
  /** The company has GitHub connected (shows the branch helper even with nothing linked yet). */
  connected: boolean;
  pullRequests: DevItem[];
  branches: DevItem[];
  commits: DevItem[];
};

export async function issueDevelopment(ticketId: string): Promise<IssueDevelopment> {
  const [connected, links] = await Promise.all([
    prisma.githubInstallation.count().then((n) => n > 0),
    prisma.githubItemIssue.findMany({
      where: { ticketId },
      select: { item: { select: { id: true, kind: true, repo: true, ref: true, title: true, url: true, state: true, author: true, happenedAt: true } } },
      orderBy: { item: { happenedAt: "desc" } },
      take: 60,
    }),
  ]);
  const out: IssueDevelopment = { connected, pullRequests: [], branches: [], commits: [] };
  for (const { item } of links) {
    const row: DevItem = { ...item, happenedAt: item.happenedAt.toISOString() };
    const list = item.kind === "PULL_REQUEST" ? out.pullRequests : item.kind === "BRANCH" ? out.branches : out.commits;
    if (list.length < 20) list.push(row);
  }
  return out;
}
