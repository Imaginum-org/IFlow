import { cookies } from "next/headers";
import { decode } from "next-auth/jwt";
import { TenantScopeError } from "./scope";

/**
 * Reads the signed-in user's organization straight from the encrypted session
 * cookie. Decryption proves the token is ours and unexpired; no database call
 * is made, so it is cheap and safe to run inside a transaction.
 *
 * This only answers "whose data is this?". Whether the user may do something
 * (active account, role) is still checked by `auth()` in each page and action.
 */
const COOKIE_NAMES = ["__Secure-authjs.session-token", "authjs.session-token"] as const;
const TTL_MS = 60_000;
const MAX_ENTRIES = 5_000;

const g = globalThis as unknown as {
  __iflowOrgByToken?: Map<string, { orgId: string; at: number }>;
  __iflowOrgInflight?: Map<string, Promise<string | null>>;
};
const memo = (g.__iflowOrgByToken ??= new Map());
const inflight = (g.__iflowOrgInflight ??= new Map());

type Jar = Awaited<ReturnType<typeof cookies>>;

function readSessionCookie(jar: Jar): { name: string; value: string } | null {
  for (const name of COOKIE_NAMES) {
    const whole = jar.get(name)?.value;
    if (whole) return { name, value: whole };
    // Large tokens are split into name.0, name.1, ...
    const chunks = jar
      .getAll()
      .filter((c) => c.name.startsWith(`${name}.`))
      .map((c) => ({ i: Number(c.name.slice(name.length + 1)), v: c.value }))
      .filter((c) => Number.isInteger(c.i))
      .sort((a, b) => a.i - b.i);
    if (chunks.length) return { name, value: chunks.map((c) => c.v).join("") };
  }
  return null;
}

async function decodeOrgId(name: string, token: string): Promise<string | null> {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new TenantScopeError("AUTH_SECRET is not set");
  try {
    const payload = await decode({ token, secret, salt: name });
    const orgId = payload && typeof payload.orgId === "string" ? payload.orgId : null;
    return orgId;
  } catch {
    return null; // tampered, expired or signed with an old secret
  }
}

export async function getSessionOrgId(): Promise<string | null> {
  let jar: Jar;
  try {
    jar = await cookies();
  } catch (err) {
    // Next.js control-flow errors (dynamic rendering bail-outs) carry a digest and must propagate.
    if (err && typeof err === "object" && "digest" in err) throw err;
    throw new TenantScopeError(
      "No request in scope (cached function, background job or script?). Use withOrg(orgId, ...) or prismaFor(orgId).",
    );
  }
  const cookie = readSessionCookie(jar);
  if (!cookie) return null;

  const hit = memo.get(cookie.value);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.orgId;

  const pending = inflight.get(cookie.value);
  if (pending) return pending;

  const p = decodeOrgId(cookie.name, cookie.value)
    .then((orgId) => {
      if (orgId) {
        memo.set(cookie.value, { orgId, at: Date.now() });
        if (memo.size > MAX_ENTRIES) memo.delete(memo.keys().next().value as string);
      }
      return orgId;
    })
    .finally(() => inflight.delete(cookie.value));
  inflight.set(cookie.value, p);
  return p;
}
