import { PrismaClient } from "@prisma/client";

/**
 * The raw, UNSCOPED Prisma client. It can read and write every company's data.
 *
 * Only use it where there is no signed-in company yet, or where crossing
 * companies is the point:
 *   - sign-in, sign-up, invites, password reset (src/lib/auth.ts, src/server/auth/*)
 *   - the IFlow platform console (src/server/platform/*)
 *   - scripts and seeds
 *
 * Everything else must import `prisma` from "@/lib/prisma", which adds the
 * company filter to every query. `pnpm test` fails if this file is imported
 * from anywhere else (see src/lib/db/tenant-guard.test.ts).
 */
const globalForPrisma = globalThis as unknown as { __iflowBasePrisma?: PrismaClient };

export const basePrisma =
  globalForPrisma.__iflowBasePrisma ??
  new PrismaClient({
    // Per-query logging adds heavy console I/O to every request; opt in with PRISMA_LOG_QUERIES=1.
    log: process.env.PRISMA_LOG_QUERIES === "1" ? ["query", "error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.__iflowBasePrisma = basePrisma;
