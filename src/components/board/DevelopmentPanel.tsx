"use client";

import { useState } from "react";
import { toast } from "sonner";
import { GitBranch, GitCommitHorizontal, GitMerge, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft, Copy } from "lucide-react";
import { Menu, MenuItem } from "@/components/ui";
import { RelativeTime } from "@/components/shared";
import { branchNameFor } from "@/lib/github-app/keys";
import type { DevItem, IssueDevelopment } from "@/lib/github-app/development";

const PR_STATE: Record<string, { label: string; cls: string; Icon: typeof GitPullRequest }> = {
  OPEN: { label: "Open", cls: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10", Icon: GitPullRequest },
  DRAFT: { label: "Draft", cls: "text-muted-foreground bg-surface-hover", Icon: GitPullRequestDraft },
  MERGED: { label: "Merged", cls: "text-violet-600 dark:text-violet-400 bg-violet-500/10", Icon: GitMerge },
  CLOSED: { label: "Closed", cls: "text-red-600 dark:text-red-400 bg-red-500/10", Icon: GitPullRequestClosed },
};

/**
 * The issue's GitHub work, like Jira's Development panel: pull requests (with their state),
 * branches and commits that mention its key, and a branch name to start from.
 */
export function DevelopmentPanel({ development, issueKey, title }: { development?: IssueDevelopment; issueKey: string; title: string }) {
  const [showCommits, setShowCommits] = useState(3);
  if (!development) return null;
  const { connected, pullRequests, branches, commits } = development;
  if (!connected && pullRequests.length + branches.length + commits.length === 0) return null;
  const branch = branchNameFor(issueKey, title);

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${what} copied`);
    } catch {
      toast.error("Couldn’t copy — your browser blocked clipboard access");
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-xs text-muted-foreground">Development</h2>
        <Menu
          label="Create branch"
          className="w-72"
          trigger={(props) => (
            <button {...props} className="flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground rounded focus-visible:outline-none focus-visible:shadow-focus">
              <GitBranch size={12} /> Create branch
            </button>
          )}
        >
          <MenuItem icon={<Copy size={13} />} onSelect={() => copy(branch, "Branch name")}>
            <span className="truncate font-mono text-xs">{branch}</span>
          </MenuItem>
          <MenuItem icon={<Copy size={13} />} onSelect={() => copy(`git checkout -b ${branch}`, "Git command")}>
            <span className="truncate font-mono text-xs">git checkout -b {branch}</span>
          </MenuItem>
        </Menu>
      </div>

      {pullRequests.length + branches.length + commits.length === 0 ? (
        <p className="text-xs text-tertiary leading-relaxed">
          Put <span className="font-mono">{issueKey}</span> in a pull request title, branch name or commit message and it shows here.
        </p>
      ) : (
        <div className="space-y-3">
          {pullRequests.length > 0 && (
            <ul className="space-y-1.5" aria-label="Pull requests">
              {pullRequests.map((pr) => (
                <PullRow key={pr.id} pr={pr} />
              ))}
            </ul>
          )}
          {branches.length > 0 && (
            <ul className="space-y-1" aria-label="Branches">
              {branches.map((b) => (
                <li key={b.id} className="flex items-center gap-1.5 text-xs min-w-0">
                  <GitBranch size={12} className="shrink-0 text-muted-foreground" />
                  <a href={b.url} target="_blank" rel="noreferrer" className="font-mono truncate text-foreground/85 hover:underline" title={`${b.repo}: ${b.ref}`}>
                    {b.ref}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {commits.length > 0 && (
            <ul className="space-y-1.5" aria-label="Commits">
              {commits.slice(0, showCommits).map((c) => (
                <li key={c.id} className="flex items-start gap-1.5 text-xs min-w-0">
                  <GitCommitHorizontal size={12} className="shrink-0 mt-0.5 text-muted-foreground" />
                  <div className="min-w-0">
                    <a href={c.url} target="_blank" rel="noreferrer" className="block truncate text-foreground/85 hover:underline" title={c.title}>
                      {c.title}
                    </a>
                    <span className="text-tertiary">
                      <span className="font-mono">{c.ref.slice(0, 7)}</span>
                      {c.author ? ` · ${c.author}` : ""} · <RelativeTime date={c.happenedAt} />
                    </span>
                  </div>
                </li>
              ))}
              {commits.length > showCommits && (
                <li>
                  <button onClick={() => setShowCommits(commits.length)} className="text-xs font-semibold text-primary hover:underline">
                    {commits.length - showCommits} more commit{commits.length - showCommits === 1 ? "" : "s"}
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function PullRow({ pr }: { pr: DevItem }) {
  const st = PR_STATE[pr.state ?? "OPEN"] ?? PR_STATE.OPEN!;
  return (
    <li className="min-w-0">
      <a href={pr.url} target="_blank" rel="noreferrer" className="group flex items-start gap-1.5 text-xs">
        <st.Icon size={13} className={`shrink-0 mt-0.5 ${st.cls.split(" ")[0]}`} aria-hidden="true" />
        <span className="min-w-0">
          <span className="block truncate text-foreground group-hover:underline" title={pr.title}>
            #{pr.ref} {pr.title}
          </span>
          <span className="text-tertiary">
            <span className={`inline-block rounded px-1 py-px text-2xs font-semibold ${st.cls}`}>{st.label}</span> {pr.repo}
          </span>
        </span>
      </a>
    </li>
  );
}
