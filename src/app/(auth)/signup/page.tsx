import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { signupsOpen, TRIAL_DAYS } from "@/lib/signup-mode";
import { AuthShell } from "@/components/shared/AuthShell";
import { buttonStyles } from "@/components/ui/styles";
import { SignupForm } from "./SignupForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Create your workspace - IFlow" };

export default async function SignupPage() {
  const session = await auth();
  if (session?.user) redirect("/overview");

  return (
    <AuthShell>
      {signupsOpen() ? (
        <SignupForm trialDays={TRIAL_DAYS} />
      ) : (
        <div>
          <h1 className="text-[24px] font-semibold tracking-[-0.02em]">Let&apos;s set up your workspace</h1>
          <p className="text-[14px] text-muted-foreground mt-2 leading-relaxed">
            We&apos;re onboarding teams one at a time right now. Tell us about your team and we&apos;ll create your
            workspace and walk you through it.
          </p>
          <div className="mt-8 flex gap-2">
            <Link href="/contact" className={buttonStyles("primary", "lg")}>
              Talk to us
            </Link>
            <Link href="/login" className={buttonStyles("secondary", "lg")}>
              Sign in
            </Link>
          </div>
        </div>
      )}
    </AuthShell>
  );
}
