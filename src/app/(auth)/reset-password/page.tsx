"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CircleAlert } from "lucide-react";
import { resetPasswordWithToken } from "@/server/auth/account.actions";
import { AuthShell } from "@/components/shared/AuthShell";
import { Button, Field } from "@/components/ui";
import { PasswordInput } from "@/components/shared/PasswordInput";

function ResetForm() {
  const router = useRouter();
  const token = useSearchParams()?.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!token) {
    return (
      <div>
        <h1 className="text-[24px] font-semibold tracking-[-0.02em]">This link is incomplete</h1>
        <p className="text-[14px] text-muted-foreground mt-2">Open the link from the email again, or ask for a new one.</p>
        <Link href="/forgot-password" className="mt-6 inline-block text-[13px] font-medium hover:underline">
          Send a new link
        </Link>
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError("Use at least 8 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    const res = await resetPasswordWithToken({ token, password });
    if (!res.ok) {
      setBusy(false);
      return setError(res.error);
    }
    router.replace("/login?reset=1");
  };

  return (
    <div>
      <h1 className="text-[24px] font-semibold tracking-[-0.02em]">Choose a new password</h1>
      <p className="text-[14px] text-muted-foreground mt-1.5">You&apos;ll be signed out on your other devices.</p>
      <form onSubmit={submit} noValidate className="mt-8 space-y-5">
        <Field label="New password" hint="At least 8 characters.">
          <PasswordInput autoFocus autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Confirm new password">
          <PasswordInput autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        {error && (
          <div className="flex items-start gap-2 text-[13px] text-red-600 dark:text-red-400" role="alert">
            <CircleAlert size={15} className="mt-px shrink-0" />
            <span>
              {error}{" "}
              {error.includes("expired") && (
                <Link href="/forgot-password" className="underline">
                  Send a new link
                </Link>
              )}
            </span>
          </div>
        )}
        <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full">
          Save new password
        </Button>
      </form>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthShell>
      <Suspense fallback={null}>
        <ResetForm />
      </Suspense>
    </AuthShell>
  );
}
