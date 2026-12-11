import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { basePrisma } from "@/lib/db/base";
import { log } from "@/lib/log";

/**
 * IFlow staff only. Re-checks the database (not just the session) and answers
 * 404 to everyone else, so the console's existence isn't advertised.
 */
export async function requirePlatformAdmin() {
  const session = await auth();
  if (!session?.user?.id) notFound();
  if (!session.user.isPlatformAdmin) {
    log.warn("authz.platform.denied", { userId: session.user.id, reason: "not_staff" });
    notFound();
  }
  const me = await basePrisma.user.findUnique({ where: { id: session.user.id }, select: { isPlatformAdmin: true, isActive: true } });
  if (!me?.isPlatformAdmin || !me.isActive) {
    // The session says staff but the database disagrees: a stale or revoked staff session.
    log.warn("authz.platform.denied", { userId: session.user.id, reason: "revoked_in_db" });
    notFound();
  }
  return session;
}
