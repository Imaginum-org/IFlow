import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { getInvitePreview } from "@/server/auth/invite";
import { AuthShell } from "@/components/shared/AuthShell";
import { siteButton } from "@/components/site/button";
import { AcceptInviteForm } from "./AcceptInviteForm";
import { SignOutButton } from "./SignOutButton";
import { CompanyMark } from "@/components/shared/CompanyMark";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Join your team · IFlow", robots: { index: false } };

const REASONS = {
  invalid: ["This invite link doesn’t work", "Check that you copied the whole link, or ask your admin for a new invite."],
  expired: ["This invite has expired", "Invites work for 7 days. Ask your admin to resend it."],
  used: ["This invite was already used", "If that was you, sign in with the email it was sent to."],
  revoked: ["This invite was cancelled", "Ask your admin for a new invite if you still need access."],
  workspace_unavailable: ["This workspace isn’t available", "Contact the person who invited you."],
} as const;

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [preview, session] = await Promise.all([getInvitePreview(token), auth()]);

  let body: React.ReactNode;
  if (!preview.ok) {
    const [title, text] = REASONS[preview.reason];
    body = (
      <>
        <h1 className="site-auth-title">{title}</h1>
        <p className="site-auth-sub">{text}</p>
        <Link href="/login" className={siteButton("secondary", "md", "site-auth-cta")}>
          Go to sign in
        </Link>
      </>
    );
  } else if (session?.user) {
    body = (
      <>
        <h1 className="site-auth-title">Join {preview.orgName}</h1>
        <p className="site-auth-sub">
          You’re signed in as <b>{session.user.displayName}</b> in{" "}
          {session.user.orgName}. This invite is for <b>{preview.email}</b>.
          Sign out first to create that account.
        </p>
        <div className="site-auth-actions">
          <SignOutButton />
          <Link href="/overview" className={siteButton("secondary")}>
            Stay signed in
          </Link>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <CompanyMark branding={{ name: preview.orgName, logoUrl: preview.logoUrl, brandColor: preview.brandColor }} size={48} className="mb-4" />
        <p className="site-auth-kicker">
          {preview.inviterName} invited you to
        </p>
        <h1 className="site-auth-title">Join {preview.orgName} on IFlow</h1>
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
