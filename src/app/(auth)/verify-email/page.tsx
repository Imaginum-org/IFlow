import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { AuthShell } from "@/components/shared/AuthShell";
import { buttonStyles } from "@/components/ui/styles";
import { ConfirmEmailButton } from "./ConfirmEmailButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Confirm your email - IFlow" };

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
        <h1 className="text-[24px] font-semibold tracking-[-0.02em]">This link is incomplete</h1>
        <p className="text-[14px] text-muted-foreground mt-2">Open the link from the email again, or send a new one from IFlow.</p>
      </>
    );
  } else if (!session?.user) {
    const back = `/verify-email?token=${encodeURIComponent(token)}`;
    body = (
      <>
        <h1 className="text-[24px] font-semibold tracking-[-0.02em]">Sign in to confirm your email</h1>
        <p className="text-[14px] text-muted-foreground mt-2 leading-relaxed">
          For your security, sign in to the account this email belongs to. You&apos;ll come straight back here.
        </p>
        <Link href={`/login?callbackUrl=${encodeURIComponent(back)}`} className={buttonStyles("primary", "lg", "mt-8 w-full")}>
          Sign in
        </Link>
      </>
    );
  } else {
    body = (
      <>
        <h1 className="text-[24px] font-semibold tracking-[-0.02em]">Confirm your email</h1>
        <p className="text-[14px] text-muted-foreground mt-2 leading-relaxed">
          Signed in as <b className="text-foreground font-medium">{session.user.displayName}</b>. Confirming lets you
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
