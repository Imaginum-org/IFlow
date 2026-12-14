import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getWorkspace } from "@/server/platform/queries";
import { requirePlatformAdmin } from "@/server/platform/guard";
import { Badge, Card, SectionLabel, StatCard, StatGroup } from "@/components/ui";
import { WorkspaceSettingsForm } from "./WorkspaceSettingsForm";
import { AdminInviteForm } from "./AdminInviteForm";
import { DeleteWorkspaceCard } from "./DeleteWorkspaceCard";
import { daysLeft, deletionStage } from "@/lib/platform/deletion";

const fmt = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(d) : "—");
// Deletion dates in UTC, as the delete card and the email to admins show them.
const fmtUtc = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);
const fmtTime = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(d);

export default async function WorkspaceDetail({ params }: { params: Promise<{ orgId: string }> }) {
  const session = await requirePlatformAdmin();
  const { orgId } = await params;
  const ws = await getWorkspace(orgId);
  if (!ws) notFound();
  const { org, members, invites, audit, usage } = ws;
  const active = members.filter((m) => m.isActive).length;
  const now = new Date();
  const stage = deletionStage(org, now);

  return (
    <div className="space-y-6">
      <Link href="/platform" className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground">
        <ArrowLeft size={14} /> All workspaces
      </Link>
      <div>
        <h1 className="text-[22px] font-semibold tracking-tight">{org.name}</h1>
        <p className="text-[12.5px] text-muted-foreground mt-1 font-mono">
          {org.slug} · {org.id} · created {fmt(org.createdAt)}
        </p>
        {stage !== "none" && org.deletionScheduledAt && (
          <p className="mt-2">
            <Badge tone="danger">Deletion scheduled for {fmtUtc(org.deletionScheduledAt)}</Badge>
          </p>
        )}
      </div>

      <StatGroup className="grid-cols-2 sm:grid-cols-5">
        <StatCard label="Active members" value={`${active}${org.seatLimit ? ` / ${org.seatLimit}` : ""}`} />
        <StatCard label="Projects" value={usage.projects} tone="info" />
        <StatCard label="Boards" value={usage.boards} tone="info" />
        <StatCard label="Tickets" value={usage.tickets} tone="primary" />
        <StatCard label="Tracked pages" value={usage.trackerPages} tone="purple" />
      </StatGroup>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card className="p-0 overflow-x-auto">
            <div className="px-4 py-3 border-b border-surface-border">
              <SectionLabel>Members · {members.length}</SectionLabel>
            </div>
            <table className="w-full text-[13px]">
              <tbody className="divide-y divide-surface-border">
                {members.map((m) => (
                  <tr key={m.id} className={m.isActive ? "" : "opacity-50"}>
                    <td className="px-4 py-2">
                      <div className="font-medium">{m.displayName}</div>
                      <div className="text-[11.5px] text-muted-foreground">
                        {m.email ?? `@${m.username}`} {m.email && !m.emailVerifiedAt && "(unconfirmed)"}
                      </div>
                    </td>
                    <td className="px-4 py-2">
                      <Badge tone={m.role === "ADMIN" ? "primary" : "neutral"}>{m.role.toLowerCase()}</Badge>
                    </td>
                    <td className="px-4 py-2 text-muted-foreground text-[12px]">{m.isActive ? `seen ${fmt(m.lastSeenAt)}` : "deactivated"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {invites.length > 0 && (
              <div className="px-4 py-3 border-t border-surface-border text-[12.5px] text-muted-foreground">
                Pending invites: {invites.map((i) => `${i.email} (${i.role.toLowerCase()})`).join(", ")}
              </div>
            )}
          </Card>

          <Card className="p-0">
            <div className="px-4 py-3 border-b border-surface-border">
              <SectionLabel>Audit log</SectionLabel>
            </div>
            {audit.length === 0 ? (
              <p className="px-4 py-6 text-[13px] text-muted-foreground">Nothing recorded yet.</p>
            ) : (
              <ul className="divide-y divide-surface-border text-[12.5px]">
                {audit.map((a) => (
                  <li key={a.id} className="px-4 py-2 flex items-center gap-3">
                    <span className="font-mono text-muted-foreground w-28 shrink-0">{fmtTime(a.createdAt)}</span>
                    <span className="font-medium">{a.action}</span>
                    <span className="text-muted-foreground truncate">{a.actor?.displayName ?? "IFlow staff"}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <WorkspaceSettingsForm
            key={`${org.status}:${org.deletionScheduledAt?.getTime() ?? 0}`}
            org={{
              id: org.id,
              name: org.name,
              plan: org.plan,
              status: org.status,
              seatLimit: org.seatLimit,
              trialEndsAt: org.trialEndsAt ? org.trialEndsAt.toISOString() : null,
            }}
          />
          <AdminInviteForm orgId={org.id} />
          <DeleteWorkspaceCard
            org={{ id: org.id, name: org.name, slug: org.slug }}
            stage={stage}
            deleteAfter={org.deletionScheduledAt?.toISOString() ?? null}
            daysLeft={daysLeft(org, now)}
            ownWorkspace={session.user.orgId === org.id}
          />
        </div>
      </div>
    </div>
  );
}
