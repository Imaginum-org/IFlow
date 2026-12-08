"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, CircleAlert, MailCheck } from "lucide-react";
import { requestPasswordReset } from "@/server/auth/account.actions";
import { AuthShell } from "@/components/shared/AuthShell";
import { Button, Field, Input } from "@/components/ui";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await requestPasswordReset({ email: email.trim().toLowerCase() });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setSent(true);
  };

  return (
    <AuthShell>
      {sent ? (
        <div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
            <MailCheck size={18} />
          </div>
          <h1 className="text-[24px] font-semibold tracking-[-0.02em] mt-5">Check your email</h1>
          <p className="text-[14px] text-muted-foreground mt-2 leading-relaxed">
            If <b className="text-foreground font-medium">{email}</b> belongs to an IFlow account with a confirmed email,
            a reset link is on its way. It works for one hour.
          </p>
          <p className="text-[13px] text-muted-foreground mt-6 leading-relaxed">
            Nothing arrived? Check spam. If you sign in with a username, or never confirmed your email, ask your
            workspace admin to reset your password from the Admin page.
          </p>
          <Link href="/login" className="mt-8 inline-flex items-center gap-1.5 text-[13px] font-medium hover:underline">
            <ArrowLeft size={14} /> Back to sign in
          </Link>
        </div>
      ) : (
        <div>
          <h1 className="text-[24px] font-semibold tracking-[-0.02em]">Reset your password</h1>
          <p className="text-[14px] text-muted-foreground mt-1.5">We&apos;ll email you a link to choose a new one.</p>
          <form onSubmit={submit} noValidate className="mt-8 space-y-5">
            <Field label="Work email">
              <Input
                type="email"
                required
                autoFocus
                autoComplete="email"
                spellCheck={false}
                autoCapitalize="none"
                className="!h-10 px-3"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            {error && (
              <div className="flex items-start gap-2 text-[13px] text-red-600 dark:text-red-400" role="alert">
                <CircleAlert size={15} className="mt-px shrink-0" />
                {error}
              </div>
            )}
            <Button type="submit" variant="primary" size="lg" loading={busy} disabled={!email.includes("@")} className="w-full">
              Send reset link
            </Button>
          </form>
          <Link href="/login" className="mt-8 inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground">
            <ArrowLeft size={14} /> Back to sign in
          </Link>
        </div>
      )}
    </AuthShell>
  );
}
