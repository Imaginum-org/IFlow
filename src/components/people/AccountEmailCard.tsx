"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, CircleAlert, Mail } from "lucide-react";
import { toast } from "sonner";
import { updateOwnEmail } from "@/server/auth/account.actions";
import { Badge, Button, Card, Field, Input } from "@/components/ui";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { ResendVerificationButton } from "@/components/shared/ResendVerificationButton";

/** "Email" section on My Profile: shows the sign-in email and lets the person add or change it. */
export function AccountEmailCard({ email, verified }: { email: string | null; verified: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(!email);
  const [value, setValue] = useState(email ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await updateOwnEmail({ email: value.trim().toLowerCase(), currentPassword: password });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    toast.success("Saved. We sent a confirmation link to your inbox.");
    setPassword("");
    setEditing(false);
    router.refresh();
  };

  return (
    <Card className="p-5" id="email">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-surface-base border border-surface-border flex items-center justify-center shrink-0 text-muted-foreground">
            <Mail size={16} />
          </div>
          <div className="min-w-0">
            <p className="text-[13.5px] font-semibold">Email</p>
            {email && !editing ? (
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="text-[13px] truncate">{email}</span>
                {verified ? (
                  <Badge tone="success">
                    <BadgeCheck size={12} /> Confirmed
                  </Badge>
                ) : (
                  <Badge tone="warning">Not confirmed</Badge>
                )}
              </div>
            ) : (
              <p className="text-[12.5px] text-muted-foreground mt-1">You can sign in with it and reset your password yourself.</p>
            )}
            {email && !verified && !editing && (
              <p className="text-[12.5px] text-muted-foreground mt-2">
                <ResendVerificationButton label="Resend confirmation link" />
              </p>
            )}
          </div>
        </div>
        {email && !editing && (
          <Button size="sm" onClick={() => setEditing(true)}>
            Change
          </Button>
        )}
      </div>

      {editing && (
        <form onSubmit={save} noValidate className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label={email ? "New email" : "Email"}>
            <Input type="email" autoComplete="email" spellCheck={false} value={value} onChange={(e) => setValue(e.target.value)} className="!h-10 px-3" />
          </Field>
          <Field label="Current password">
            <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          {error && (
            <div className="sm:col-span-2 flex items-start gap-2 text-[13px] text-red-600 dark:text-red-400" role="alert">
              <CircleAlert size={15} className="mt-px shrink-0" />
              {error}
            </div>
          )}
          <div className="sm:col-span-2 flex gap-2">
            <Button type="submit" variant="primary" loading={busy} disabled={!value.includes("@") || !password}>
              Save and send confirmation
            </Button>
            {email && (
              <Button type="button" variant="ghost" onClick={() => { setEditing(false); setValue(email); setError(null); }}>
                Cancel
              </Button>
            )}
          </div>
        </form>
      )}
    </Card>
  );
}
