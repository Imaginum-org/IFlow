import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { getInvitePreview } from "@/server/auth/invite";
import { AuthShell } from "@/components/shared/AuthShell";
import { buttonStyles } from "@/components/ui/styles";
import { AcceptInviteForm } from "./AcceptInviteForm";
import { SignOutButton } from "./SignOutButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Join your team - IFlow", robots: { index: false } };

const REASONS = {
  invalid: ["This invite link doesn't work", "Check that you copied the whole link, or ask your admin for a new invite."],
  expired: ["This invite has expired", "Invites work for 7 days. Ask your admin to resend it."],
  used: ["This invite was already used", "If that was you, sign in with the email it was sent to."],
  revoked: ["This invite was cancelled", "Ask your admin for a new invite if you still need access."],
  workspace_unavailable: ["This workspace isn't available", "Contact the person who invited you."],
} as const;

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [preview, session] = await Promise.all([getInvitePreview(token), auth()]);

  let body: React.ReactNode;
  if (!preview.ok) {
    const [title, text] = REASONS[preview.reason];
    body = (
      <>
        <h1 className="text-[24px] font-semibold tracking-[-0.02em]">{title}</h1>
        <p className="text-[14px] text-muted-foreground mt-2 leading-relaxed">{text}</p>
        <Link href="/login" className={buttonStyles("secondary", "lg", "mt-8")}>
          Go to sign in
        </Link>
      </>
    );
  } else if (session?.user) {
    body = (
      <>
        <h1 className="text-[24px] font-semibold tracking-[-0.02em]">Join {preview.orgName}</h1>
        <p className="text-[14px] text-muted-foreground mt-2 leading-relaxed">
          You&apos;re signed in as <b className="text-foreground font-medium">{session.user.displayName}</b> in{" "}
          {session.user.orgName}. This invite is for <b className="text-foreground font-medium">{preview.email}</b>.
          Sign out first to create that account.
        </p>
        <div className="mt-8 flex gap-2">
          <SignOutButton />
          <Link href="/overview" className={buttonStyles("secondary", "lg")}>
            Stay signed in
          </Link>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <p className="text-[12.5px] font-medium text-muted-foreground">
          {preview.inviterName} invited you to
        </p>
        <h1 className="text-[24px] font-semibold tracking-[-0.02em] mt-1">Join {preview.orgName} on IFlow</h1>
        <AcceptInviteForm token={token} email={preview.email} />
      </>
    );
  }

  return (
    <AuthShell>
      <div>{body}</div>
    </AuthShell>
  );
}
