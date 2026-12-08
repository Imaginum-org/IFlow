import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { basePrisma } from "@/lib/db/base";

/**
 * IFlow staff only. Re-checks the database (not just the session) and answers
 * 404 to everyone else, so the console's existence isn't advertised.
 */
export async function requirePlatformAdmin() {
  const session = await auth();
  if (!session?.user?.id || !session.user.isPlatformAdmin) notFound();
  const me = await basePrisma.user.findUnique({ where: { id: session.user.id }, select: { isPlatformAdmin: true, isActive: true } });
  if (!me?.isPlatformAdmin || !me.isActive) notFound();
  return session;
}
