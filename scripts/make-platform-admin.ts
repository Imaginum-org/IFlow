/**
 * Grants (or removes) IFlow staff access to the platform console at /platform.
 * There is deliberately no way to do this from the web app.
 *
 *   pnpm tsx scripts/make-platform-admin.ts <username-or-email>
 *   pnpm tsx scripts/make-platform-admin.ts <username-or-email> --revoke
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const [who, flag] = process.argv.slice(2);
  if (!who) {
    console.error("Usage: pnpm tsx scripts/make-platform-admin.ts <username-or-email> [--revoke]");
    process.exit(1);
  }
  const revoke = flag === "--revoke";
  const where = who.includes("@") ? { email: who.toLowerCase() } : { username: who };
  const user = await prisma.user.findUnique({ where, select: { id: true, username: true, displayName: true, isPlatformAdmin: true } });
  if (!user) {
    console.error(`No user found for "${who}".`);
    process.exit(1);
  }
  await prisma.user.update({
    where: { id: user.id },
    // Ending their sessions makes the change take effect at the next sign-in.
    data: { isPlatformAdmin: !revoke, sessionVersion: { increment: 1 } },
  });
  console.log(`${revoke ? "Removed" : "Granted"} platform admin for ${user.displayName} (${user.username}). They need to sign in again.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
