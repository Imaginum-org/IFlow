/**
 * Fixed-window rate limiter.
 *
 * With UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN set, counts are shared
 * by every server instance (needed on Vercel, where each request may hit a
 * different instance). Without them it falls back to in-process memory, which
 * is fine for local development and a single server.
 */
const memory = ((globalThis as unknown as { __iflowRate?: Map<string, { count: number; resetAt: number }> }).__iflowRate ??=
  new Map());

export type RateResult = { ok: boolean; remaining: number; retryAfterSec: number };

async function hitUpstash(key: string, windowMs: number): Promise<number | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/multi-exec`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      // SET NX starts the window with its expiry; INCR then counts inside it.
      body: JSON.stringify([
        ["SET", key, "0", "PX", String(windowMs), "NX"],
        ["INCR", key],
      ]),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const out = (await res.json()) as Array<{ result?: unknown }>;
    const count = Number(out?.[1]?.result);
    return Number.isFinite(count) ? count : null;
  } catch {
    return null; // Redis unreachable: fall back to memory rather than locking everyone out
  }
}

function hitMemory(key: string, windowMs: number): { count: number; resetAt: number } {
  const now = Date.now();
  let entry = memory.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowMs };
    memory.set(key, entry);
    if (memory.size > 10_000) {
      for (const [k, v] of memory) if (v.resetAt <= now) memory.delete(k);
    }
  }
  entry.count += 1;
  return entry;
}

/** Count one attempt for `key`; `ok` is false once `limit` is passed inside `windowMs`. */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateResult> {
  const fullKey = `iflow:rl:${key}`;
  const shared = await hitUpstash(fullKey, windowMs);
  if (shared !== null) {
    return { ok: shared <= limit, remaining: Math.max(0, limit - shared), retryAfterSec: Math.ceil(windowMs / 1000) };
  }
  const local = hitMemory(fullKey, windowMs);
  return {
    ok: local.count <= limit,
    remaining: Math.max(0, limit - local.count),
    retryAfterSec: Math.max(1, Math.ceil((local.resetAt - Date.now()) / 1000)),
  };
}

/** Best-effort client IP from proxy headers (Vercel sets x-forwarded-for). */
export function clientIp(headers: Headers | { get(name: string): string | null }): string {
  const fwd = headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return headers.get("x-real-ip") ?? "unknown";
}
