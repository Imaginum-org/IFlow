import type { Metadata } from "next";
import Link from "next/link";
import { MailCheck } from "lucide-react";
import { auth } from "@/lib/auth";
import { AuthShell } from "@/components/shared/AuthShell";
import { siteButton } from "@/components/site/button";
import { ConfirmEmailButton } from "./ConfirmEmailButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Confirm your email · IFlow" };

/**
 * Landing page for the link in the confirmation email. Nothing happens on GET
 * (mail scanners open links); the signed-in person presses a button instead.
 */
export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const session = await auth();

  let body: React.ReactNode;
  if (!token) {
    body = (
      <>
        <h1 className="site-auth-title">This link is incomplete</h1>
        <p className="site-auth-sub">Open the link from the email again, or send a new one from IFlow.</p>
      </>
    );
  } else if (!session?.user) {
    const back = `/verify-email?token=${encodeURIComponent(token)}`;
    body = (
      <>
        <div className="site-auth-ic" aria-hidden="true">
          <MailCheck size={20} />
        </div>
        <h1 className="site-auth-title">Sign in to confirm your email</h1>
        <p className="site-auth-sub">
          For your security, sign in to the account this email belongs to. You’ll come straight back here.
        </p>
        <Link href={`/login?callbackUrl=${encodeURIComponent(back)}`} className={siteButton("primary", "md", "site-btn-block site-auth-cta")}>
          Sign in
        </Link>
      </>
    );
  } else {
    body = (
      <>
        <div className="site-auth-ic" aria-hidden="true">
          <MailCheck size={20} />
        </div>
        <h1 className="site-auth-title">Confirm your email</h1>
        <p className="site-auth-sub">
          Signed in as <b>{session.user.displayName}</b>. Confirming lets you
          reset your password by email and receive notifications.
        </p>
        <ConfirmEmailButton token={token} />
      </>
    );
  }

  return (
    <AuthShell>
      <div>{body}</div>
    </AuthShell>
  );
}
