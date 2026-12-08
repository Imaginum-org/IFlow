"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { updateWorkspace } from "@/server/platform/actions";
import { Button, Card, Field, Input, SectionLabel, Select, useConfirm } from "@/components/ui";

type Org = {
  id: string;
  name: string;
  plan: "FREE" | "TEAM" | "BUSINESS" | "ENTERPRISE";
  status: "TRIAL" | "ACTIVE" | "SUSPENDED" | "CLOSED";
  seatLimit: number | null;
  trialEndsAt: string | null;
};

export function WorkspaceSettingsForm({ org }: { org: Org }) {
  const router = useRouter();
  const [name, setName] = useState(org.name);
  const [plan, setPlan] = useState(org.plan);
  const [status, setStatus] = useState(org.status);
  const [seats, setSeats] = useState(org.seatLimit ? String(org.seatLimit) : "");
  const [trialEnds, setTrialEnds] = useState(org.trialEndsAt ? org.trialEndsAt.slice(0, 10) : "");
  const [busy, setBusy] = useState(false);
  const { confirm: ask, dialog: confirmDialog } = useConfirm();

  const save = async () => {
    if ((status === "SUSPENDED" || status === "CLOSED") && status !== org.status) {
      const ok = await ask({
        title: `${status === "CLOSED" ? "Close" : "Suspend"} ${org.name}?`,
        description: "Everyone in this workspace is signed out within a minute and can't sign back in. Their data is kept.",
        confirmLabel: status === "CLOSED" ? "Close workspace" : "Suspend",
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(true);
    const res = await updateWorkspace({
      orgId: org.id,
      name,
      plan,
      status,
      seatLimit: seats ? Number(seats) : null,
      trialEndsAt: trialEnds ? new Date(`${trialEnds}T23:59:59Z`).toISOString() : null,
    });
    setBusy(false);
    if (!res.success) return toast.error(res.error);
    toast.success("Workspace updated");
    router.refresh();
  };

  return (
    <Card className="p-4 space-y-4">
      <SectionLabel>Plan and access</SectionLabel>
      <Field label="Company name">
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Plan">
          <Select value={plan} onChange={(e) => setPlan(e.target.value as Org["plan"])}>
            <option value="FREE">Free</option>
            <option value="TEAM">Team</option>
            <option value="BUSINESS">Business</option>
            <option value="ENTERPRISE">Enterprise</option>
          </Select>
        </Field>
        <Field label="Status">
          <Select value={status} onChange={(e) => setStatus(e.target.value as Org["status"])}>
            <option value="TRIAL">Trial</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="CLOSED">Closed</option>
          </Select>
        </Field>
        <Field label="Seat limit">
          <Input inputMode="numeric" placeholder="No limit" value={seats} onChange={(e) => setSeats(e.target.value.replace(/[^0-9]/g, ""))} />
        </Field>
        <Field label="Trial ends">
          <Input type="date" value={trialEnds} onChange={(e) => setTrialEnds(e.target.value)} />
        </Field>
      </div>
      <p className="text-[12px] text-muted-foreground">Suspended and closed workspaces can&apos;t sign in. Data is kept.</p>
      <Button variant="primary" loading={busy} onClick={save} className="w-full">
        Save changes
      </Button>
      {confirmDialog}
    </Card>
  );
}
