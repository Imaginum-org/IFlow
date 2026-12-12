"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { CircleAlert, CircleCheck } from "lucide-react";
import { loginSchema } from "@/lib/validators";
import { Button, Field, Input } from "@/components/ui";
import { FormNotice, PasswordInput } from "@/components/shared/PasswordInput";
import { siteButton } from "@/components/site/button";

type LoginValues = z.infer<typeof loginSchema>;

const NOTICES = {
  changed: "Password updated. Sign in with your new password.",
  reset: "Password reset. Sign in with your new password.",
  joined: "You’re in. Sign in to open your workspace.",
} as const;
export type LoginNotice = keyof typeof NOTICES;

export function LoginForm({ callbackUrl, notice, defaultIdentifier }: { callbackUrl: string; notice?: LoginNotice; defaultIdentifier?: string }) {
  const router = useRouter();
  const [authError, setAuthError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema), defaultValues: { identifier: defaultIdentifier ?? "" } });

  const onSubmit = async (data: LoginValues) => {
    setIsLoading(true);
    setAuthError(null);
    const { signIn } = await import("next-auth/react");
    const result = await signIn("credentials", { identifier: data.identifier, password: data.password, redirect: false });
    if (result?.error) {
      setAuthError(
        result.code === "rate_limited"
          ? "Too many attempts. Wait a few minutes and try again."
          : result.code === "workspace_unavailable"
            ? "This workspace is suspended. Contact your administrator or IFlow support."
            : result.error === "CredentialsSignin"
              ? "That email, username or password isn’t right."
              : "Something went wrong. Please try again.",
      );
      setIsLoading(false);
      return;
    }
    router.push(callbackUrl);
    router.refresh();
  };

  return (
    <div>
      <h1 className="site-auth-title">Sign in to IFlow</h1>
      <p className="site-auth-sub">Use your work email, or the username your admin gave you.</p>

      {notice && (
        <div className="site-auth-notice">
          <FormNotice tone="success">
            <CircleCheck size={15} className="mt-px shrink-0" /> {NOTICES[notice]}
          </FormNotice>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="site-auth-form">
        <Field label="Email or username" error={errors.identifier?.message}>
          <Input
            id="identifier"
            type="text"
            autoComplete="username"
            autoFocus={!defaultIdentifier}
            spellCheck={false}
            autoCapitalize="none"
            className="!h-10 px-3"
            aria-invalid={!!errors.identifier}
            {...register("identifier")}
          />
        </Field>

        <Field
          label="Password"
          error={errors.password?.message}
          after={
            <Link href="/forgot-password" className="site-field-after">
              Forgot password?
            </Link>
          }
        >
          <PasswordInput id="password" autoComplete="current-password" autoFocus={!!defaultIdentifier} aria-invalid={!!errors.password} {...register("password")} />
        </Field>

        {authError && (
          <div className="site-auth-error" role="alert">
            <CircleAlert size={15} className="mt-px shrink-0" />
            {authError}
          </div>
        )}

        <Button type="submit" variant="primary" size="lg" loading={isLoading} className={siteButton("primary", "md", "site-btn-block")}>
          {isLoading ? "Signing in…" : "Continue"}
        </Button>
      </form>

      <p className="site-auth-alt">
        New to IFlow?{" "}
        <Link href="/signup">
          Create a workspace for your team
        </Link>
        . Joining a team? Open the invite link from your email.
      </p>
    </div>
  );
}
