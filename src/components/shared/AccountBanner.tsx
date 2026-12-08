import Link from "next/link";
import { MailWarning } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { ResendVerificationButton } from "./ResendVerificationButton";

/**
 * Thin bar above the page for accounts without a confirmed email. Rendered
 * only when the session says the email isn't confirmed, so it costs nothing
 * for everyone else.
 */
export async function AccountBanner({ userId }: { userId: string }) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerifiedAt: true } });
  if (!user || user.emailVerifiedAt) return null;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 sm:px-6 py-2 border-b border-amber-500/20 bg-amber-500/[0.06] text-[12.5px] text-amber-800 dark:text-amber-300">
      <MailWarning size={14} className="shrink-0" />
      {user.email ? (
        <>
          <span className="min-w-0">
            Confirm <b className="font-medium">{user.email}</b> so you can reset your password and get notifications.
          </span>
          <ResendVerificationButton />
        </>
      ) : (
        <>
          <span className="min-w-0">Add your email so you can reset your password yourself and get notifications.</span>
          <Link href="/profile#email" className="font-medium underline underline-offset-2 hover:no-underline">
            Add email
          </Link>
        </>
      )}
    </div>
  );
}
