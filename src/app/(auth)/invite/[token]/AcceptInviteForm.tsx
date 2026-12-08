"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CircleAlert } from "lucide-react";
import { acceptInvite } from "@/server/auth/invite.actions";
import { Button, Field, Input } from "@/components/ui";
import { PasswordInput } from "@/components/shared/PasswordInput";

export function AcceptInviteForm({ token, email }: { token: string; email: string }) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (displayName.trim().length < 2) return setError("Enter your name as teammates should see it.");
    if (password.length < 8) return setError("Use at least 8 characters for your password.");
    setBusy(true);
    const res = await acceptInvite({ token, displayName: displayName.trim(), password });
    if (!res.ok) {
      setBusy(false);
      return setError(res.error);
    }
    const { signIn } = await import("next-auth/react");
    const login = await signIn("credentials", { identifier: res.email, password, redirect: false });
    if (login?.error) {
      router.replace("/login?joined=1");
      return;
    }
    router.replace("/overview");
    router.refresh();
  };

  return (
    <form onSubmit={submit} noValidate className="mt-8 space-y-5">
      <Field label="Email" hint="You'll sign in with this email.">
        <Input value={email} readOnly disabled className="!h-10 px-3" autoComplete="username" />
      </Field>
      <Field label="Your name">
        <Input autoFocus autoComplete="name" className="!h-10 px-3" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={60} />
      </Field>
      <Field label="Choose a password" hint="At least 8 characters.">
        <PasswordInput autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      {error && (
        <div className="flex items-start gap-2 text-[13px] text-red-600 dark:text-red-400" role="alert">
          <CircleAlert size={15} className="mt-px shrink-0" />
          {error}
        </div>
      )}
      <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full group">
        {busy ? (
          "Joining…"
        ) : (
          <>
            Join workspace
            <ArrowRight size={15} className="opacity-70 group-hover:translate-x-0.5 transition-transform" />
          </>
        )}
      </Button>
    </form>
  );
}
