"use client";

import { useState } from "react";
import { toast } from "sonner";
import { createAdminInvite } from "@/server/platform/actions";
import { Button, Card, Field, Input, SectionLabel } from "@/components/ui";

export function AdminInviteForm({ orgId }: { orgId: string }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  return (
    <Card className="p-4 space-y-4">
      <SectionLabel>Invite an admin</SectionLabel>
      <Field label="Email" hint="Use when the customer's admin left or lost their invite.">
        <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </Field>
      <Button
        className="w-full"
        loading={busy}
        disabled={!email.includes("@")}
        onClick={async () => {
          setBusy(true);
          const res = await createAdminInvite({ orgId, email: email.trim().toLowerCase() });
          setBusy(false);
          if (!res.success) return toast.error(res.error);
          setLink(res.data.link);
          await navigator.clipboard?.writeText(res.data.link).catch(() => undefined);
          toast.success(res.data.emailed ? "Invite emailed and link copied" : "Invite link copied");
        }}
      >
        Create admin invite
      </Button>
      {link && <Input readOnly value={link} className="font-mono text-[11.5px]" />}
    </Card>
  );
}
