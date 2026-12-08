import Link from "next/link";
import { listWorkspaces } from "@/server/platform/queries";
import { requirePlatformAdmin } from "@/server/platform/guard";
import { Badge, Card, StatCard, StatGroup } from "@/components/ui";
import { NewWorkspaceButton } from "./NewWorkspaceButton";

const STATUS_TONE = { ACTIVE: "success", TRIAL: "info", SUSPENDED: "warning", CLOSED: "danger" } as const;
const fmt = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(d) : "—");

export default async function PlatformHome() {
  await requirePlatformAdmin();
  const orgs = await listWorkspaces();
  const totals = {
    orgs: orgs.length,
    paying: orgs.filter((o) => o.status === "ACTIVE").length,
    trials: orgs.filter((o) => o.status === "TRIAL").length,
    members: orgs.reduce((n, o) => n + o.members, 0),
  };

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Workspaces</h1>
          <p className="text-[13px] text-muted-foreground mt-1">Every customer company on this IFlow deployment.</p>
        </div>
        <NewWorkspaceButton />
      </div>

      <StatGroup className="grid-cols-2 sm:grid-cols-4">
        <StatCard label="Workspaces" value={totals.orgs} />
        <StatCard label="Active" value={totals.paying} tone="success" />
        <StatCard label="On trial" value={totals.trials} tone="info" />
        <StatCard label="Active members" value={totals.members} tone="primary" />
      </StatGroup>

      <Card className="p-0 overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="text-left text-[12px] text-muted-foreground border-b border-surface-border">
            <tr>
              <th className="px-4 py-2.5 font-medium">Company</th>
              <th className="px-4 py-2.5 font-medium">Plan</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 font-medium text-right">Seats</th>
              <th className="px-4 py-2.5 font-medium text-right">Tickets</th>
              <th className="px-4 py-2.5 font-medium">Last active</th>
              <th className="px-4 py-2.5 font-medium">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-surface-border">
            {orgs.map((o) => (
              <tr key={o.id} className="hover:bg-surface-hover/50">
                <td className="px-4 py-2.5">
                  <Link href={`/platform/orgs/${o.id}`} className="font-medium hover:underline">
                    {o.name}
                  </Link>
                  <div className="text-[11.5px] text-muted-foreground font-mono">{o.slug}</div>
                </td>
                <td className="px-4 py-2.5">{o.plan}</td>
                <td className="px-4 py-2.5">
                  <Badge tone={STATUS_TONE[o.status]}>{o.status.toLowerCase()}</Badge>
                  {o.status === "TRIAL" && o.trialEndsAt && <div className="text-[11.5px] text-muted-foreground mt-0.5">ends {fmt(o.trialEndsAt)}</div>}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">
                  {o.members}
                  {o.seatLimit ? ` / ${o.seatLimit}` : ""}
                  {o.pendingInvites > 0 && <div className="text-[11.5px] text-muted-foreground">+{o.pendingInvites} invited</div>}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums">{o.tickets}</td>
                <td className="px-4 py-2.5 text-muted-foreground">{fmt(o.lastSeenAt)}</td>
                <td className="px-4 py-2.5 text-muted-foreground">{fmt(o.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
