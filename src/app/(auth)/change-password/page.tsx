"use client";

export const dynamic = "force-dynamic";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { updateOwnPasswordSchema } from "@/lib/validators";
import { updateOwnPassword } from "@/server/actions/user.actions";
import type { z } from "zod";
import { Eye, EyeOff, CircleAlert } from "lucide-react";
import { AuthShell } from "@/components/shared/AuthShell";
import { Button, Field, Input } from "@/components/ui";
import { siteButton } from "@/components/site/button";

type ChangePasswordForm = z.infer<typeof updateOwnPasswordSchema>;

function PasswordInput({
  show,
  onToggle,
  ...props
}: React.ComponentProps<"input"> & { show: boolean; onToggle: () => void }) {
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className="!h-10 px-3 pr-10" />
      <button
        type="button"
        onClick={onToggle}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors"
        aria-label={show ? "Hide password" : "Show password"}
      >
        {show ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  );
}

export default function ChangePasswordPage() {
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
    watch,
  } = useForm<ChangePasswordForm>({ resolver: zodResolver(updateOwnPasswordSchema) });

  const newPasswordValue = watch("newPassword", "");

  const onSubmit = async (data: ChangePasswordForm) => {
    setIsLoading(true);
    setServerError(null);

    const result = await updateOwnPassword(data);

    if (!result.success) {
      setServerError(result.error);
      setIsLoading(false);
      return;
    }

    // Force session refresh — sign out and redirect to login
    const { signOut } = await import("next-auth/react");
    await signOut({ redirect: false });
    window.location.href = "/login?changed=1";
  };

  return (
    <AuthShell>
      <div>
        <div>
          <h1 className="site-auth-title">Set a new password</h1>
          <p className="site-auth-sub">Replace the temporary password before you continue.</p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="site-auth-form">
          <Field label="Temporary password" error={errors.currentPassword?.message}>
            <PasswordInput
              id="currentPassword"
              autoComplete="current-password"
              autoFocus
                            show={showCurrent}
              onToggle={() => setShowCurrent(!showCurrent)}
              aria-invalid={!!errors.currentPassword}
              {...register("currentPassword")}
            />
          </Field>

          <Field
            label="New password"
            error={errors.newPassword?.message}
            hint={
              newPasswordValue.length > 0 && newPasswordValue.length < 8
                ? `${8 - newPasswordValue.length} more character${8 - newPasswordValue.length !== 1 ? "s" : ""} required`
                : "At least 8 characters"
            }
          >
            <PasswordInput
              id="newPassword"
              autoComplete="new-password"
                            show={showNew}
              onToggle={() => setShowNew(!showNew)}
              aria-invalid={!!errors.newPassword}
              {...register("newPassword")}
            />
          </Field>

          {serverError && (
            <div className="site-auth-error" role="alert">
              <CircleAlert size={15} className="mt-px shrink-0" />
              {serverError}
            </div>
          )}

          <Button type="submit" variant="primary" size="lg" loading={isLoading} className={siteButton("primary", "md", "site-btn-block")}>
            {isLoading ? "Saving…" : "Save and sign in again"}
          </Button>
        </form>

        <div className="site-auth-alt site-auth-alt-row">
          <Link href="/overview">
            Back to IFlow
          </Link>
          <button
            onClick={async () => {
              const { signOut } = await import("next-auth/react");
              signOut({ callbackUrl: "/login" });
            }}
            type="button"
          >
            Sign out
          </button>
        </div>
      </div>
    </AuthShell>
  );
}
