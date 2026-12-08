import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Explicit organization context for code that runs outside a signed-in
 * request: cached functions, `after()` callbacks, webhooks, scripts, tests.
 *
 *   await withOrg(orgId, () => prisma.ticket.findMany())
 *
 * Inside the callback, the scoped `prisma` client uses `orgId` instead of
 * reading the session. The callback's promise is awaited inside the context, so
 * lazily-run Prisma queries still see it.
 */
const g = globalThis as unknown as { __iflowOrgStorage?: AsyncLocalStorage<{ orgId: string }> };
const storage = (g.__iflowOrgStorage ??= new AsyncLocalStorage<{ orgId: string }>());

export function withOrg<T>(orgId: string, fn: () => T | Promise<T>): Promise<T> {
  if (!orgId) throw new Error("withOrg: orgId is required");
  return storage.run({ orgId }, async () => await fn());
}

export function getContextOrgId(): string | undefined {
  return storage.getStore()?.orgId;
}
