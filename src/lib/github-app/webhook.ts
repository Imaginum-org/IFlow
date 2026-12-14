/**
 * Handles one GitHub webhook event for one connected company (the route verified the signature
 * and found the company by `installation.id`). Runs inside withOrg(orgId).
 *
 *   pull_request          store/refresh the PR; post opened / merged / closed in project channels;
 *                         a merge moves its issues to Done (per-board switch)
 *   pull_request_review   post approvals and change requests
 *   push                  commits that mention issues, Smart Commits, branches that mention issues
 *   create / delete       branches appearing and disappearing
 *   installation          app removed or suspended on GitHub
 */
import { prisma } from "@/lib/prisma";
import { log, logId } from "@/lib/log";
import { keysInBranch, keysInText, keysOfPullRequest, parseSmartCommits } from "./keys";
import { applySmartCommits, deleteItem, moveMergedIssues, postGithubEvent, resolveKeys, upsertItem } from "./sync";

export type Installation = { id: string; organizationId: string; accountLogin: string };

type J = Record<string, unknown>;
const o = (v: unknown): J => (v && typeof v === "object" && !Array.isArray(v) ? (v as J) : {});
const s = (v: unknown, max = 500): string | null => (typeof v === "string" && v ? v.slice(0, max) : null);
const date = (v: unknown): Date | null => {
  const d = typeof v === "string" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};
const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
const repoOf = (payload: J): { name: string; url: string } | null => {
  const r = o(payload.repository);
  const name = s(r.full_name, 140);
  const url = s(r.html_url, 300);
  return name && REPO.test(name) && url?.startsWith("https://github.com/") ? { name, url } : null;
};
const safeUrl = (v: unknown) => {
  const u = s(v, 500);
  return u && u.startsWith("https://github.com/") ? u : null;
};

async function ids(keys: string[]): Promise<string[]> {
  return [...new Set((await resolveKeys(keys)).values())];
}

export async function handleGithubEvent(event: string, payload: J, inst: Installation): Promise<string> {
  switch (event) {
    case "ping":
      return "pong";
    case "installation":
      return onInstallation(payload, inst);
    case "pull_request":
      return onPullRequest(payload, inst);
    case "pull_request_review":
      return onReview(payload, inst);
    case "push":
      return onPush(payload, inst);
    case "create":
    case "delete":
      return onRef(event, payload, inst);
    default:
      return "ignored";
  }
}

async function onInstallation(payload: J, inst: Installation): Promise<string> {
  const action = s(payload.action, 40);
  if (action === "deleted") {
    await prisma.githubInstallation.delete({ where: { id: inst.id } });
    await prisma.auditLog.create({ data: { actorId: null, action: "github.uninstalled", targetType: "GithubInstallation", targetId: inst.id, meta: { account: inst.accountLogin, via: "github" } } });
    return "removed";
  }
  if (action === "suspend" || action === "unsuspend") {
    await prisma.githubInstallation.update({ where: { id: inst.id }, data: { suspendedAt: action === "suspend" ? new Date() : null } });
    return action;
  }
  return "ignored";
}

function prState(pr: J): "OPEN" | "DRAFT" | "MERGED" | "CLOSED" {
  if (pr.merged === true || s(pr.merged_at)) return "MERGED";
  if (s(pr.state) === "closed") return "CLOSED";
  return pr.draft === true ? "DRAFT" : "OPEN";
}

async function onPullRequest(payload: J, inst: Installation): Promise<string> {
  const repo = repoOf(payload);
  const pr = o(payload.pull_request);
  const number = typeof pr.number === "number" ? pr.number : null;
  const url = safeUrl(pr.html_url);
  if (!repo || !number || !url) return "ignored";
  const title = s(pr.title, 300) ?? `#${number}`;
  const branch = s(o(pr.head).ref, 255);
  const ticketIds = await ids(keysOfPullRequest(title, branch));
  const state = prState(pr);
  const author = s(o(pr.user).login, 100);
  const saved = await upsertItem(
    {
      installationId: inst.id,
      kind: "PULL_REQUEST",
      repo: repo.name,
      ref: String(number),
      title,
      url,
      state,
      author,
      branch,
      happenedAt: date(pr.merged_at) ?? date(pr.closed_at) ?? date(pr.updated_at) ?? new Date(),
    },
    ticketIds,
  );
  if (!saved) return "no issues";

  const action = s(payload.action, 40);
  const who = s(o(payload.sender).login, 100) ?? author ?? "Someone";
  const label = `pull request #${number} ${title}`;
  const where = ` in ${repo.name}`;
  if (action === "opened" || action === "reopened") {
    await postGithubEvent(inst.organizationId, saved.linked, `${who} ${action} ${label}${where}`);
  } else if (action === "closed" && state === "MERGED" && saved.previousState !== "MERGED") {
    const moved = await moveMergedIssues(saved.linked, `pull request #${number}`);
    await postGithubEvent(inst.organizationId, saved.linked, `${who} merged ${label}${where}${moved.length ? ", and it moved to Done" : ""}`);
  } else if (action === "closed" && state === "CLOSED") {
    await postGithubEvent(inst.organizationId, saved.linked, `${who} closed ${label}${where} without merging`);
  } else if (saved.newlyLinked.length) {
    // Renamed to mention another issue: tell that issue's project.
    await postGithubEvent(inst.organizationId, saved.newlyLinked, `${who} linked ${label}${where}`);
  }
  return `pr ${state.toLowerCase()}`;
}

async function onReview(payload: J, inst: Installation): Promise<string> {
  if (s(payload.action, 40) !== "submitted") return "ignored";
  const repo = repoOf(payload);
  const pr = o(payload.pull_request);
  const review = o(payload.review);
  const verdict = s(review.state, 40)?.toLowerCase();
  if (!repo || typeof pr.number !== "number" || (verdict !== "approved" && verdict !== "changes_requested")) return "ignored";
  const item = await prisma.githubItem.findFirst({
    where: { kind: "PULL_REQUEST", repo: repo.name, ref: String(pr.number) },
    select: { title: true, issues: { select: { ticketId: true } } },
  });
  if (!item || item.issues.length === 0) return "no issues";
  const who = s(o(review.user).login, 100) ?? "Someone";
  const what = verdict === "approved" ? "approved" : "requested changes on";
  await postGithubEvent(inst.organizationId, item.issues.map((i) => i.ticketId), `${who} ${what} pull request #${pr.number} ${item.title}`);
  return `review ${verdict}`;
}

async function onPush(payload: J, inst: Installation): Promise<string> {
  const repo = repoOf(payload);
  const ref = s(payload.ref, 300);
  if (!repo || !ref?.startsWith("refs/heads/")) return "ignored";
  const branch = ref.slice("refs/heads/".length);
  if (payload.deleted === true) {
    await deleteItem("BRANCH", repo.name, branch);
    return "branch deleted";
  }

  const branchIssues = await ids(keysInBranch(branch));
  if (branchIssues.length) {
    await upsertItem(
      {
        installationId: inst.id,
        kind: "BRANCH",
        repo: repo.name,
        ref: branch,
        title: branch,
        url: `${repo.url}/tree/${branch.split("/").map(encodeURIComponent).join("/")}`,
        author: s(o(payload.sender).login, 100),
        happenedAt: date(o(payload.head_commit).timestamp) ?? new Date(),
      },
      branchIssues,
    );
  }

  let commits = 0;
  let smart = 0;
  const list = Array.isArray(payload.commits) ? payload.commits.slice(0, 50) : [];
  for (const raw of list) {
    const c = o(raw);
    const sha = s(c.id, 64);
    const message = s(c.message, 5000);
    const url = safeUrl(c.url);
    if (!sha || !/^[0-9a-f]{7,64}$/i.test(sha) || !message || !url) continue;
    const keys = keysInText(message);
    if (keys.length === 0) continue;
    const ticketIds = await ids(keys);
    if (ticketIds.length === 0) continue;
    const author = o(c.author);
    const saved = await upsertItem(
      {
        installationId: inst.id,
        kind: "COMMIT",
        repo: repo.name,
        ref: sha,
        title: message.split(/\r?\n/)[0]!.slice(0, 300),
        url,
        author: s(author.username, 100) ?? s(author.name, 100),
        branch,
        happenedAt: date(c.timestamp) ?? new Date(),
      },
      ticketIds,
    );
    if (!saved) continue;
    commits++;
    // Smart Commits run once per commit: the first time IFlow sees it (a commit pushed to a
    // second branch, or a redelivered webhook, does nothing again).
    if (saved.created && c.distinct !== false) {
      try {
        smart += await applySmartCommits(parseSmartCommits(message), s(author.email, 320), `commit ${sha.slice(0, 7)} in ${repo.name}`);
      } catch (error) {
        log.error("github.smart_commit_failed", { error, org: logId(inst.organizationId) });
      }
    }
  }
  return `push: ${commits} commits, ${smart} smart commands`;
}

async function onRef(event: "create" | "delete", payload: J, inst: Installation): Promise<string> {
  if (s(payload.ref_type, 20) !== "branch") return "ignored";
  const repo = repoOf(payload);
  const branch = s(payload.ref, 255);
  if (!repo || !branch) return "ignored";
  if (event === "delete") {
    await deleteItem("BRANCH", repo.name, branch);
    return "branch deleted";
  }
  const ticketIds = await ids(keysInBranch(branch));
  if (ticketIds.length === 0) return "no issues";
  await upsertItem(
    {
      installationId: inst.id,
      kind: "BRANCH",
      repo: repo.name,
      ref: branch,
      title: branch,
      url: `${repo.url}/tree/${branch.split("/").map(encodeURIComponent).join("/")}`,
      author: s(o(payload.sender).login, 100),
      happenedAt: new Date(),
    },
    ticketIds,
  );
  return "branch created";
}
