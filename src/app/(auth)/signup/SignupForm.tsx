"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { CircleAlert } from "lucide-react";
import { signupSchema } from "@/lib/validators";
import { signupAction } from "@/server/auth/account.actions";
import { Button, Field, Input } from "@/components/ui";
import { PasswordInput } from "@/components/shared/PasswordInput";
import { siteButton } from "@/components/site/button";

type SignupValues = z.infer<typeof signupSchema>;

export function SignupForm({ trialDays }: { trialDays: number }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const {
    register,
    handleSubmit,
    setError: setFieldError,
    formState: { errors },
  } = useForm<SignupValues>({ resolver: zodResolver(signupSchema) });

  const onSubmit = async (values: SignupValues) => {
    setBusy(true);
    setError(null);
    const res = await signupAction(values);
    if (!res.ok) {
      if (res.field && res.field in values) setFieldError(res.field as keyof SignupValues, { message: res.error });
      else setError(res.error);
      setBusy(false);
      return;
    }
    const { signIn } = await import("next-auth/react");
    const login = await signIn("credentials", { identifier: values.email, password: values.password, redirect: false });
    if (login?.error) {
      // Account exists; let them sign in by hand rather than showing a confusing error.
      router.push("/login?joined=1");
      return;
    }
    router.push("/overview");
    router.refresh();
  };

  return (
    <div>
      <h1 className="site-auth-title">Create your team’s workspace</h1>
      <p className="site-auth-sub">
        Free for {trialDays} days. No card needed. You’ll be the workspace admin.
      </p>

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="site-auth-form">
        <Field label="Company or team name" error={errors.companyName?.message}>
          <Input autoFocus autoComplete="organization" className="!h-10 px-3" aria-invalid={!!errors.companyName} {...register("companyName")} />
        </Field>
        <Field label="Your name" error={errors.displayName?.message}>
          <Input autoComplete="name" className="!h-10 px-3" aria-invalid={!!errors.displayName} {...register("displayName")} />
        </Field>
        <Field label="Work email" error={errors.email?.message}>
          <Input
            type="email"
            autoComplete="email"
            spellCheck={false}
            autoCapitalize="none"
            className="!h-10 px-3"
            aria-invalid={!!errors.email}
            {...register("email")}
          />
        </Field>
        <Field label="Password" hint="At least 8 characters." error={errors.password?.message}>
          <PasswordInput autoComplete="new-password" aria-invalid={!!errors.password} {...register("password")} />
        </Field>

        {error && (
          <div className="site-auth-error" role="alert">
            <CircleAlert size={15} className="mt-px shrink-0" />
            {error}
          </div>
        )}

        <Button type="submit" variant="primary" size="lg" loading={busy} className={siteButton("primary", "md", "site-btn-block")}>
          {busy ? "Setting up your workspace…" : "Create workspace"}
        </Button>
        <p className="site-auth-fine">
          By creating a workspace you agree to the{" "}
          <Link href="/terms">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy">
            Privacy Policy
          </Link>
          .
        </p>
      </form>

      <p className="site-auth-alt">
        Already using IFlow?{" "}
        <Link href="/login">
          Sign in
        </Link>
      </p>
    </div>
  );
}
