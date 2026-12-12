"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleAlert, MailCheck } from "lucide-react";
import { requestPasswordReset } from "@/server/auth/account.actions";
import { AuthShell } from "@/components/shared/AuthShell";
import { Button, Field, Input } from "@/components/ui";
import { siteButton } from "@/components/site/button";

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
          <div className="site-auth-ic" aria-hidden="true">
            <MailCheck size={20} />
          </div>
          <h1 className="site-auth-title">Check your email</h1>
          <p className="site-auth-sub">
            If <b>{email}</b> belongs to an IFlow account with a confirmed email,
            a reset link is on its way. It works for one hour.
          </p>
          <p className="site-auth-note">
            Nothing arrived? Check spam. If you sign in with a username, or never confirmed your email, ask your
            workspace admin to reset your password from the Admin page.
          </p>
          <Link href="/login" className="site-auth-link">
            Back to sign in
          </Link>
        </div>
      ) : (
        <div>
          <h1 className="site-auth-title">Reset your password</h1>
          <p className="site-auth-sub">We’ll email you a link to choose a new one.</p>
          <form onSubmit={submit} noValidate className="site-auth-form">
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
              <div className="site-auth-error" role="alert">
                <CircleAlert size={15} className="mt-px shrink-0" />
                {error}
              </div>
            )}
            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={busy}
              disabled={!email.includes("@")}
              className={siteButton("primary", "md", "site-btn-block")}
            >
              Send reset link
            </Button>
          </form>
          <Link href="/login" className="site-auth-link site-auth-link-muted">
            Back to sign in
          </Link>
        </div>
      )}
    </AuthShell>
  );
}
