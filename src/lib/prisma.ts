import { Prisma } from "@prisma/client";
import { basePrisma } from "@/lib/db/base";
import { getContextOrgId } from "@/lib/db/context";
import { MODEL_META } from "@/lib/db/schema-meta";
import { scopeArgs, scopeOrganizationArgs, TenantScopeError } from "@/lib/db/scope";

export { withOrg } from "@/lib/db/context";
export { TenantScopeError } from "@/lib/db/scope";

/**
 * The app's database client. Every query is limited to ONE organization:
 *
 *   1. the org passed to withOrg(orgId, fn) / prismaFor(orgId), else
 *   2. the org in the signed-in user's session cookie, else
 *   3. the query is refused (TenantScopeError) — never "all companies".
 *
 * Platform tables (sign-in tokens, sales leads) are refused here; auth and
 * platform code use `basePrisma` from "@/lib/db/base" instead.
 * See docs/MULTI_TENANCY.md.
 */
/** The organization the current code is running for (context first, then session). */
export async function currentOrgId(): Promise<string> {
  return orgFromContextOrSession();
}

async function orgFromContextOrSession(): Promise<string> {
  const fromContext = getContextOrgId();
  if (fromContext) return fromContext;
  const { getSessionOrgId } = await import("@/lib/db/session-org");
  const fromSession = await getSessionOrgId();
  if (fromSession) return fromSession;
  throw new TenantScopeError("No organization for this request: user is not signed in.");
}

function tenantExtension(resolveOrgId: () => string | Promise<string>) {
  return Prisma.defineExtension({
    name: "iflow-tenant",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (model === "Organization") {
            return query(scopeOrganizationArgs(operation, args, await resolveOrgId()) as typeof args);
          }
          if (!MODEL_META.get(model)?.tenant) {
            throw new TenantScopeError(`${model} is platform data. Use basePrisma in auth or platform code.`);
          }
          return query(scopeArgs(MODEL_META, model, operation, args, await resolveOrgId()) as typeof args);
        },
      },
      // Raw SQL can't be scoped automatically. Write it against basePrisma in a
      // reviewed file, with an explicit "organizationId" = $1 filter.
      $queryRaw: rawRefused,
      $executeRaw: rawRefused,
      $queryRawUnsafe: rawRefused,
      $executeRawUnsafe: rawRefused,
    },
  });
}

function rawRefused(): never {
  throw new TenantScopeError(
    "Raw SQL is not allowed on the tenant-scoped client. Use basePrisma with an explicit organizationId filter.",
  );
}

const makeClient = (resolveOrgId: () => string | Promise<string>) => basePrisma.$extends(tenantExtension(resolveOrgId));
export type ScopedPrisma = ReturnType<typeof makeClient>;
/** The client passed to `prisma.$transaction(async (tx) => ...)`; also scoped. */
export type Tx = Parameters<Parameters<ScopedPrisma["$transaction"]>[0]>[0];

const g = globalThis as unknown as { __iflowPrisma?: ScopedPrisma; __iflowPrismaFor?: Map<string, ScopedPrisma> };

export const prisma: ScopedPrisma = (g.__iflowPrisma ??= makeClient(orgFromContextOrSession));

const forOrg = (g.__iflowPrismaFor ??= new Map<string, ScopedPrisma>());

/** A client fixed to one organization (for cached functions and background work). */
export function prismaFor(orgId: string): ScopedPrisma {
  if (!orgId) throw new TenantScopeError("prismaFor: orgId is required");
  let client = forOrg.get(orgId);
  if (!client) {
    client = makeClient(() => orgId);
    forOrg.set(orgId, client);
    if (forOrg.size > 500) forOrg.delete(forOrg.keys().next().value as string);
  }
  return client;
}
