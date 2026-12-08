"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Plus } from "lucide-react";
import { toast } from "sonner";
import { createWorkspace } from "@/server/platform/actions";
import { Button, Dialog, Field, Input, Select } from "@/components/ui";

export function NewWorkspaceButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [plan, setPlan] = useState<"FREE" | "TEAM" | "BUSINESS" | "ENTERPRISE">("TEAM");
  const [seats, setSeats] = useState("100");
  const [trialDays, setTrialDays] = useState("14");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ link: string; emailed: boolean } | null>(null);

  const close = () => {
    setOpen(false);
    setCreated(null);
    setError(null);
    setName("");
    setAdminEmail("");
    router.refresh();
  };

  const submit = async () => {
    setError(null);
    setBusy(true);
    const res = await createWorkspace({
      name,
      adminEmail: adminEmail.trim().toLowerCase(),
      plan,
      seatLimit: seats.trim() ? Number(seats) : null,
      trialDays: Number(trialDays || 0),
    });
    setBusy(false);
    if (!res.success) return setError(res.error);
    setCreated({ link: res.data.inviteLink, emailed: res.data.emailed });
  };

  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        <Plus size={15} /> New workspace
      </Button>
      {open &&
        (created ? (
          <Dialog title="Workspace created" onClose={close} footer={<Button variant="primary" onClick={close}>Done</Button>}>
            <p className="text-[13px] text-muted-foreground leading-relaxed">
              {created.emailed ? "We emailed the admin their invite. " : "Email isn't configured, so send this link yourself. "}
              The link makes them the workspace admin and works for 14 days.
            </p>
            <div className="mt-4 flex items-center gap-2">
              <Input readOnly value={created.link} className="font-mono text-[12px]" />
              <Button
                onClick={() => {
                  navigator.clipboard?.writeText(created.link);
                  toast.success("Copied");
                }}
              >
                <Copy size={13} /> Copy
              </Button>
            </div>
          </Dialog>
        ) : (
          <Dialog
            title="New workspace"
            description="For a customer you've onboarded by hand. They get a starter project and board."
            onClose={close}
            footer={
              <>
                <Button onClick={close}>Cancel</Button>
                <Button variant="primary" loading={busy} onClick={submit} disabled={name.trim().length < 2 || !adminEmail.includes("@")}>
                  Create and invite admin
                </Button>
              </>
            }
          >
            <div className="space-y-4">
              <Field label="Company name">
                <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field label="Admin's email" hint="They'll get an invite to become the workspace admin.">
                <Input type="email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} />
              </Field>
              <div className="grid grid-cols-3 gap-3">
                <Field label="Plan">
                  <Select value={plan} onChange={(e) => setPlan(e.target.value as typeof plan)}>
                    <option value="FREE">Free</option>
                    <option value="TEAM">Team</option>
                    <option value="BUSINESS">Business</option>
                    <option value="ENTERPRISE">Enterprise</option>
                  </Select>
                </Field>
                <Field label="Seat limit">
                  <Input inputMode="numeric" placeholder="No limit" value={seats} onChange={(e) => setSeats(e.target.value.replace(/[^0-9]/g, ""))} />
                </Field>
                <Field label="Trial days">
                  <Input inputMode="numeric" value={trialDays} onChange={(e) => setTrialDays(e.target.value.replace(/[^0-9]/g, ""))} />
                </Field>
              </div>
              {error && <p className="text-[13px] text-red-600 dark:text-red-400">{error}</p>}
            </div>
          </Dialog>
        ))}
    </>
  );
}
