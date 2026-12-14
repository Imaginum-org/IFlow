"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, GitPullRequest, RefreshCw, Unplug } from "lucide-react";
import { Badge, Button, buttonStyles, Card, CardHeader, useConfirm } from "@/components/ui";
import { RelativeTime } from "@/components/shared";
import { disconnectGithub, syncGithub } from "@/server/actions/github-app.actions";
import type { GithubAdminView } from "@/lib/github-app/admin-view";

const RESULT: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "GitHub is connected. Recent pull requests and branches are loading." },
  updated: { ok: true, text: "GitHub connection updated." },
  cancelled: { ok: false, text: "GitHub wasn't connected: the install was cancelled." },
  expired: { ok: false, text: "That GitHub link expired or was for another workspace. Click Connect GitHub again." },
  "no-code": { ok: false, text: "GitHub didn't confirm who installed the app. Turn on “Request user authorization during installation” in the app's settings (docs/GITHUB.md)." },
  "not-yours": { ok: false, text: "Your GitHub account can't manage that installation, so it wasn't connected." },
  taken: { ok: false, text: "That GitHub account is already connected to another IFlow workspace." },
  "admins-only": { ok: false, text: "Only workspace admins can connect GitHub." },
  "not-configured": { ok: false, text: "GitHub isn't set up on this IFlow server yet." },
  failed: { ok: false, text: "Couldn't finish connecting GitHub. Try again." },
};

/**
 * Admin → GitHub: connect the IFlow GitHub App (like Jira's and Slack's GitHub apps). Pull
 * requests, branches and commits that mention issue keys then show on those issues.
 */
export function GithubCard({ view }: { view: GithubAdminView }) {
  const router = useRouter();
  const params = useSearchParams();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const r = params.get("github");
    const msg = r ? RESULT[r] : null;
    if (!msg) return;
    if (msg.ok) toast.success(msg.text);
    else toast.error(msg.text);
    router.replace("/admin#github", { scroll: false });
  }, [params, router]);

  const disconnect = async (id: string, account: string) => {
    const ok = await confirm({
      title: `Disconnect ${account}?`,
      description: "IFlow removes its app from that GitHub account and forgets the pull requests, branches and commits it showed on issues. Nothing changes on GitHub.",
      confirmLabel: "Disconnect",
      danger: true,
    });
    if (!ok) return;
    setBusy(id);
    const res = await disconnectGithub({ id });
    setBusy(null);
    if (!res.success) return toast.error(res.error);
    toast.success(`Disconnected ${account}`);
    router.refresh();
  };

  const sync = async (id: string) => {
    setBusy(`sync:${id}`);
    const res = await syncGithub({ id });
    setBusy(null);
    if (!res.success) return toast.error(res.error);
    toast.success(`Checked ${res.data.repos} repositor${res.data.repos === 1 ? "y" : "ies"}: ${res.data.items} pull requests and branches mention issues`);
    router.refresh();
  };

  return (
    <Card>
      {dialog}
      <div id="github" className="scroll-mt-20" />
      <CardHeader
        title="GitHub"
        description="Pull requests, branches and commits on the issues they mention"
        icon={<GitPullRequest size={16} />}
        action={
          view.configured ? (
            <a href="/api/github/install" className={buttonStyles(view.installations.length ? "secondary" : "primary", "sm")}>
              {view.installations.length ? "Connect another account" : "Connect GitHub"}
            </a>
          ) : undefined
        }
      />
      <div className="p-4 space-y-3 text-sm">
        {!view.configured ? (
          <p className="text-muted-foreground">
            GitHub isn&apos;t set up on this IFlow server yet. IFlow staff add the IFlow GitHub App&apos;s keys (see docs/GITHUB.md), then
            a Connect button appears here.
          </p>
        ) : view.installations.length === 0 ? (
          <p className="text-muted-foreground">
            Install the IFlow app on your GitHub organization and pick repositories. Mention an issue key such as DEV-42 in a pull
            request title, a branch name or a commit message and it shows on that issue. A merged pull request moves its issues to
            Done (each board can turn that off in its settings), and commits can say <code className="font-mono">DEV-42 #done</code> or{" "}
            <code className="font-mono">DEV-42 #comment text</code>.
          </p>
        ) : (
          <ul className="divide-y divide-surface-border rounded-lg border border-surface-border">
            {view.installations.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-foreground flex items-center gap-2">
                    {i.accountLogin}
                    <Badge tone="neutral">{i.accountType === "Organization" ? "Organization" : "Personal"}</Badge>
                    {i.suspended && <Badge tone="warning">Suspended on GitHub</Badge>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {i.items} linked pull requests, branches and commits
                    {i.lastSyncedAt && (
                      <>
                        {" "}
                        · last full check <RelativeTime date={i.lastSyncedAt} />
                      </>
                    )}
                  </p>
                </div>
                <a href={i.manageUrl} target="_blank" rel="noreferrer" className={buttonStyles("ghost", "sm")}>
                  Repositories <ExternalLink size={12} />
                </a>
                <Button size="sm" variant="ghost" onClick={() => sync(i.id)} loading={busy === `sync:${i.id}`}>
                  <RefreshCw size={13} /> Sync now
                </Button>
                <Button size="sm" variant="ghost" onClick={() => disconnect(i.id, i.accountLogin)} loading={busy === i.id}>
                  <Unplug size={13} /> Disconnect
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
