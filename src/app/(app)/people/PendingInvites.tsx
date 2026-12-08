"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, Copy, X } from "lucide-react";
import { toast } from "sonner";
import { resendInvitation, revokeInvitation } from "@/server/actions/invite.actions";
import { Badge, Button, Card, SectionLabel } from "@/components/ui";

export type PendingInvite = {
  id: string;
  email: string;
  role: string;
  expiresAt: Date;
  invitedBy: string;
};

const ROLE_LABEL: Record<string, string> = { ADMIN: "Admin", MANAGER: "Manager", MEMBER: "Member" };

export function PendingInvites({ invites }: { invites: PendingInvite[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  if (!invites.length) return null;
  const now = Date.now();

  return (
    <Card className="p-0 overflow-hidden">
      <div className="px-4 py-3 border-b border-surface-border flex items-center justify-between">
        <SectionLabel>Pending invites · {invites.length}</SectionLabel>
      </div>
      <ul className="divide-y divide-surface-border">
        {invites.map((inv) => {
          const expired = new Date(inv.expiresAt).getTime() < now;
          const days = Math.max(0, Math.ceil((new Date(inv.expiresAt).getTime() - now) / 86_400_000));
          return (
            <li key={inv.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[13px]">
              <span className="font-medium truncate min-w-0 flex-1">{inv.email}</span>
              <Badge>{ROLE_LABEL[inv.role] ?? inv.role}</Badge>
              <span className="flex items-center gap-1 text-[12px] text-muted-foreground">
                <Clock size={12} /> {expired ? "Expired" : `${days}d left`} · by {inv.invitedBy}
              </span>
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  loading={busy === `r:${inv.id}`}
                  onClick={async () => {
                    setBusy(`r:${inv.id}`);
                    const res = await resendInvitation({ invitationId: inv.id });
                    setBusy(null);
                    if (!res.success) return toast.error(res.error);
                    await navigator.clipboard?.writeText(res.data.link).catch(() => undefined);
                    toast.success(res.data.emailed ? "New link emailed and copied" : "New invite link copied");
                    router.refresh();
                  }}
                >
                  <Copy size={13} /> {expired ? "Renew link" : "New link"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Cancel invite for ${inv.email}`}
                  loading={busy === `x:${inv.id}`}
                  onClick={async () => {
                    setBusy(`x:${inv.id}`);
                    const res = await revokeInvitation({ invitationId: inv.id });
                    setBusy(null);
                    if (!res.success) return toast.error(res.error);
                    toast.success("Invite cancelled");
                    router.refresh();
                  }}
                >
                  <X size={13} />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
