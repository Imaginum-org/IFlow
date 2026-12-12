import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { signupsOpen, TRIAL_DAYS } from "@/lib/signup-mode";
import { AuthShell } from "@/components/shared/AuthShell";
import { siteButton } from "@/components/site/button";
import { SignupForm } from "./SignupForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Create your workspace · IFlow" };

export default async function SignupPage() {
  const session = await auth();
  if (session?.user) redirect("/overview");

  return (
    <AuthShell>
      {signupsOpen() ? (
        <SignupForm trialDays={TRIAL_DAYS} />
      ) : (
        <div>
          <h1 className="site-auth-title">Let’s set up your workspace</h1>
          <p className="site-auth-sub">
            We’re onboarding teams one at a time right now. Tell us about your team and we’ll create your
            workspace and walk you through it.
          </p>
          <div className="site-auth-actions">
            <Link href="/contact" className={siteButton("primary")}>
              Talk to us
            </Link>
            <Link href="/login" className={siteButton("secondary")}>
              Sign in
            </Link>
          </div>
        </div>
      )}
    </AuthShell>
  );
}
