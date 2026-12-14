/**
 * GitHub → IFlow: storing pull requests, branches and commits that mention issue keys, and what
 * follows from them (merged PR → Done, Smart Commits, posts in project channels).
 *
 * Everything here runs for ONE company: call it inside withOrg(orgId, …) (the webhook route and
 * the sync do), so the scoped client keeps every read and write inside that company.
 */
import type { ColumnCategory, GithubItemKind, GithubPrState } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { issueKey, parseIssueKey } from "@/lib/board/keys";
import { bestKeyMatch, issueKeyWhere, KEY_MATCH_SELECT } from "@/lib/board/key-lookup";
import { ticketAccessWhere } from "@/lib/authz/boards";
import { isTrackerManaged } from "@/lib/page-tracker/server";
import { recordSprintChanges, sprintSide } from "@/lib/sprints/record";
import { addWatchers, notifyTicket, previewText } from "@/lib/notify";
import { pushChat } from "@/lib/chat/push";
import { log, logId } from "@/lib/log";
import { transitionColumn, type SmartCommand } from "./keys";

export const GITHUB_ACTOR = { id: null, name: "GitHub" } as const;

/** Issue ids for these keys (current, renamed-board and moved-issue keys all count). */
export async function resolveKeys(keys: readonly string[]): Promise<Map<string, string>> {
  const parsed = keys.map((k) => ({ k, p: parseIssueKey(k) })).filter((x): x is { k: string; p: NonNullable<typeof x.p> } => !!x.p);
  if (parsed.length === 0) return new Map();
  const rows = await prisma.ticket.findMany({
    where: { OR: parsed.map(({ p }) => issueKeyWhere(p)) },
    select: { id: true, ...KEY_MATCH_SELECT },
    take: 50,
  });
  const out = new Map<string, string>();
  for (const { k, p } of parsed) {
    const t = bestKeyMatch(rows, p);
    if (t) out.set(k, t.id);
  }
  return out;
}

export type ItemInput = {
  installationId: string;
  kind: GithubItemKind;
  repo: string;
  ref: string;
  title: string;
  url: string;
  state?: GithubPrState | null;
  author?: string | null;
  branch?: string | null;
  happenedAt: Date;
};

/**
 * Saves the item and links it to these issues. Pull requests and branches follow their current
 * text (a key taken out of a PR title unlinks it); commits never change, so links only grow.
 * Nothing is stored for an item that mentions no issue.
 */
export async function upsertItem(input: ItemInput, ticketIds: readonly string[]): Promise<{ id: string; created: boolean; linked: string[]; newlyLinked: string[]; previousState: GithubPrState | null } | null> {
  const clip = (s: string | null | undefined, n: number) => (s ? s.slice(0, n) : null);
  const existing = await prisma.githubItem.findFirst({
    where: { kind: input.kind, repo: input.repo, ref: input.ref },
    select: { id: true, state: true, issues: { select: { ticketId: true } } },
  });
  if (!existing && ticketIds.length === 0) return null;
  const data = {
    installationId: input.installationId,
    title: clip(input.title, 300) ?? input.ref,
    url: clip(input.url, 500) ?? "",
    state: input.state ?? null,
    author: clip(input.author, 100),
    branch: clip(input.branch, 255),
    happenedAt: input.happenedAt,
  };
  const item = existing
    ? await prisma.githubItem.update({ where: { id: existing.id }, data, select: { id: true } })
    : await prisma.githubItem.create({ data: { ...data, kind: input.kind, repo: input.repo.slice(0, 140), ref: input.ref.slice(0, 255) }, select: { id: true } });
  const before = new Set(existing?.issues.map((i) => i.ticketId) ?? []);
  const now = new Set(ticketIds);
  if (input.kind !== "COMMIT") {
    const gone = [...before].filter((id) => !now.has(id));
    if (gone.length) await prisma.githubItemIssue.deleteMany({ where: { itemId: item.id, ticketId: { in: gone } } });
  }
  const fresh = ticketIds.filter((id) => !before.has(id));
  if (fresh.length) await prisma.githubItemIssue.createMany({ data: fresh.map((ticketId) => ({ itemId: item.id, ticketId })), skipDuplicates: true });
  if (input.kind !== "COMMIT" && now.size === 0) {
    // Nothing mentions an issue any more: forget it.
    await prisma.githubItem.delete({ where: { id: item.id } });
    return null;
  }
  const linked = input.kind === "COMMIT" ? [...new Set([...before, ...ticketIds])] : [...now];
  return { id: item.id, created: !existing, linked, newlyLinked: fresh, previousState: existing?.state ?? null };
}

export async function deleteItem(kind: GithubItemKind, repo: string, ref: string): Promise<void> {
  await prisma.githubItem.deleteMany({ where: { kind, repo, ref } });
}

type Actor = { userId: string | null; name: string; via: "github" | null };

/**
 * Moves an issue to a column as GitHub (merged PR) or as a person (Smart Commit). Page Tracker
 * cards are left alone: their status follows Page Tracker's review rules. Returns the column's
 * name when it moved.
 */
async function moveIssue(ticketId: string, pick: (columns: { id: string; name: string; order: number; category: ColumnCategory }[]) => { id: string; name: string; category: ColumnCategory } | null, actor: Actor): Promise<string | null> {
  const t = await prisma.ticket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      columnId: true,
      sprintId: true,
      storyPoints: true,
      type: true,
      column: { select: { name: true, category: true } },
      board: { select: { columns: { select: { id: true, name: true, order: true, category: true } } } },
    },
  });
  if (!t) return null;
  const to = pick(t.board.columns);
  if (!to || to.id === t.columnId) return null;
  if (await isTrackerManaged(t.id)) return null;
  const wasDone = t.column.category === "DONE";
  const isDone = to.category === "DONE";
  await prisma.$transaction(async (tx) => {
    const max = await tx.ticket.aggregate({ where: { columnId: to.id }, _max: { order: true } });
    const updated = await tx.ticket.update({
      where: { id: t.id },
      data: {
        columnId: to.id,
        order: (max._max.order ?? -1) + 1,
        lastActivityAt: new Date(),
        ...(isDone && !wasDone && { completedAt: new Date() }),
        ...(!isDone && wasDone && { completedAt: null }),
      },
    });
    if (isDone !== wasDone) {
      await recordSprintChanges(tx, [{ ticketId: t.id, before: sprintSide(t, t.column.category), after: sprintSide(updated, to.category) }], actor.userId);
    }
    await tx.activityLog.create({
      data: { ticketId: t.id, userId: actor.userId, via: actor.via, action: wasDone && !isDone ? "REOPENED" : "MOVED", fromValue: t.column.name, toValue: to.name },
    });
  });
  return to.name;
}

/** A merged pull request moves its issues to Done, on boards where that switch is on. */
export async function moveMergedIssues(ticketIds: readonly string[], prLabel: string): Promise<string[]> {
  const moved: string[] = [];
  const tickets = await prisma.ticket.findMany({
    where: { id: { in: [...ticketIds] }, board: { githubMoveOnMerge: true }, column: { category: { not: "DONE" } }, type: { not: "EPIC" } },
    select: { id: true },
  });
  for (const t of tickets) {
    const name = await moveIssue(
      t.id,
      (cols) => [...cols].sort((a, b) => a.order - b.order).find((c) => c.category === "DONE") ?? null,
      { userId: null, name: "GitHub", via: "github" },
    );
    if (name) {
      moved.push(t.id);
      await notifyTicket({ ticketId: t.id, actor: GITHUB_ACTOR, summary: (k) => `moved ${k} to ${name}: ${prLabel} was merged` });
    }
  }
  return moved;
}

/**
 * Smart Commits from one commit, run as the IFlow person whose verified email is the commit's
 * author email, on issues that person can open. Unknown authors change nothing (as in Jira).
 */
export async function applySmartCommits(commands: readonly SmartCommand[], authorEmail: string | null, commitLabel: string): Promise<number> {
  if (commands.length === 0 || !authorEmail) return 0;
  const user = await prisma.user.findFirst({
    where: { email: authorEmail.trim().toLowerCase(), emailVerifiedAt: { not: null }, isActive: true },
    select: { id: true, role: true, displayName: true },
  });
  if (!user) return 0;
  const keys = [...new Set(commands.flatMap((c) => c.keys))];
  const ids = await resolveKeys(keys);
  const allowed = new Set(
    (await prisma.ticket.findMany({ where: { AND: [{ id: { in: [...ids.values()] } }, ticketAccessWhere({ id: user.id, role: user.role })] }, select: { id: true } })).map((t) => t.id),
  );
  let done = 0;
  for (const cmd of commands) {
    for (const key of cmd.keys) {
      const ticketId = ids.get(key);
      if (!ticketId || !allowed.has(ticketId)) continue;
      if (cmd.kind === "comment") {
        const body = `${cmd.text}\n\n(from ${commitLabel})`.slice(0, 5000);
        const comment = await prisma.$transaction(async (tx) => {
          const c = await tx.comment.create({ data: { ticketId, authorId: user.id, body }, select: { id: true } });
          await tx.activityLog.create({ data: { ticketId, userId: user.id, action: "COMMENTED" } });
          await tx.ticket.update({ where: { id: ticketId }, data: { lastActivityAt: new Date() } });
          return c;
        });
        await addWatchers(ticketId, [user.id]);
        await notifyTicket({ ticketId, actor: { id: user.id, name: user.displayName }, summary: (k) => `commented on ${k}`, body: previewText(cmd.text, 240), commentId: comment.id });
        done++;
      } else {
        const name = await moveIssue(ticketId, (cols) => transitionColumn(cols, cmd), { userId: user.id, name: user.displayName, via: null });
        if (name) {
          await notifyTicket({ ticketId, actor: { id: user.id, name: user.displayName }, summary: (k) => `moved ${k} to ${name} from a commit` });
          done++;
        }
      }
    }
  }
  return done;
}

/**
 * One post per project channel for a GitHub event, however many of that project's issues it
 * mentions ("asha merged pull request #12 Fix login in acme/web"). The issue preview shows the
 * first of them. Author: none, shown as "GitHub". Fail-soft.
 */
export async function postGithubEvent(orgId: string, ticketIds: readonly string[], text: string): Promise<void> {
  try {
    if (ticketIds.length === 0) return;
    const tickets = await prisma.ticket.findMany({
      where: { id: { in: [...ticketIds] } },
      select: { id: true, number: true, board: { select: { key: true, projectId: true } } },
      orderBy: { createdAt: "asc" },
    });
    const byProject = new Map<string, typeof tickets>();
    for (const t of tickets) byProject.set(t.board.projectId, [...(byProject.get(t.board.projectId) ?? []), t]);
    for (const [projectId, list] of byProject) {
      const channels = await prisma.channel.findMany({ where: { projectId, archivedAt: null, kind: { not: "DM" } }, select: { id: true }, take: 10 });
      const others = list.slice(1).map((t) => issueKey(t.board.key, t.number));
      const body = `${text}${others.length ? ` (also ${others.slice(0, 4).join(", ")}${others.length > 4 ? "…" : ""})` : ""}`.slice(0, 200);
      for (const channel of channels) {
        const message = await prisma.message.create({
          data: { channelId: channel.id, kind: "ISSUE_EVENT", authorId: null, ticketId: list[0]!.id, body },
          select: { id: true, createdAt: true },
        });
        await prisma.channel.update({ where: { id: channel.id }, data: { lastMessageAt: message.createdAt } });
        const members = await prisma.channelMember.findMany({ where: { channelId: channel.id, user: { isActive: true } }, select: { userId: true } });
        pushChat(orgId, members.map((m) => m.userId), { t: "msg", c: channel.id, m: message.id });
      }
    }
  } catch (error) {
    log.error("github.channel_post_failed", { error, tickets: ticketIds.length, first: logId(ticketIds[0]) });
  }
}
