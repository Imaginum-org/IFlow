/**
 * Fixed-window rate limiter.
 *
 * With UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN set, counts are shared
 * by every server instance (needed on Vercel, where each request may hit a
 * different instance). Without them it falls back to in-process memory, which
 * is fine for local development and a single server.
 */
import { log } from "./log";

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
    if (!res.ok) {
      warnUpstashDown({ status: res.status });
      return null;
    }
    const out = (await res.json()) as Array<{ result?: unknown }>;
    const count = Number(out?.[1]?.result);
    return Number.isFinite(count) ? count : null;
  } catch (error) {
    warnUpstashDown(error);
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

/** Where counts are kept: shared Redis (Upstash) or this server instance's memory. */
export function rateLimitMode(): "upstash" | "memory" {
  return process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN ? "upstash" : "memory";
}

let lastUpstashWarn = 0;
/** At most one "Redis unreachable" line a minute per instance. */
function warnUpstashDown(error?: unknown) {
  if (Date.now() - lastUpstashWarn < 60_000) return;
  lastUpstashWarn = Date.now();
  log.warn("rate_limit.upstash_unreachable", { fallback: "memory", error });
}

let warnedMemory = false;
function warnIfMemoryInProduction() {
  if (warnedMemory || process.env.NODE_ENV !== "production" || rateLimitMode() === "upstash") return;
  warnedMemory = true;
  log.warn("rate_limit.memory_mode", {
    note: "UPSTASH_REDIS_REST_URL/TOKEN are not set: limits are kept per server instance, which is much weaker on serverless hosts.",
  });
}

async function readUpstash(key: string): Promise<number | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const res = await fetch(url.replace(/\/$/, ""), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(["GET", key]),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const out = (await res.json()) as { result?: unknown };
    const n = Number(out?.result ?? 0);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/**
 * Checks `key` WITHOUT counting an attempt: `ok` is false once `limit` attempts were
 * counted (with rateLimit) inside the current window. Use it to count only failures:
 * peek before the work, rateLimit() after a failure.
 */
export async function peekRateLimit(key: string, limit: number): Promise<{ ok: boolean; count: number }> {
  const fullKey = `iflow:rl:${key}`;
  const shared = await readUpstash(fullKey);
  if (shared !== null) return { ok: shared < limit, count: shared };
  const entry = memory.get(fullKey);
  const count = entry && entry.resetAt > Date.now() ? entry.count : 0;
  return { ok: count < limit, count };
}

/** Count one attempt for `key`; `ok` is false once `limit` is passed inside `windowMs`. */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateResult> {
  warnIfMemoryInProduction();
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

/**
 * Gives back one attempt counted for `key` with rateLimit() (never below zero,
 * and the window's expiry is kept). Use it when an attempt that was counted up
 * front turns out not to count, e.g. a sign-in that succeeded.
 */
export async function undoRateLimit(key: string): Promise<void> {
  const fullKey = `iflow:rl:${key}`;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    try {
      // Only an existing, positive count is decremented: DECR on a missing key would
      // create one at -1 with no expiry.
      const res = await fetch(url.replace(/\/$/, ""), {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify([
          "EVAL",
          "local v = tonumber(redis.call('GET', KEYS[1]) or '0') if v > 0 then return redis.call('DECR', KEYS[1]) end return 0",
          "1",
          fullKey,
        ]),
        cache: "no-store",
      });
      if (res.ok) return;
    } catch {
      /* fall through to memory, as rateLimit does */
    }
  }
  const entry = memory.get(fullKey);
  if (entry && entry.resetAt > Date.now() && entry.count > 0) entry.count -= 1;
}

type HeaderGetter = Headers | { get(name: string): string | null };

/** A plausible IPv4/IPv6 literal (also "::ffff:1.2.3.4"); anything else is ignored so it can't shape rate-limit keys. */
function cleanIp(value: string | null | undefined): string | null {
  const v = value?.trim();
  if (!v || v.length > 45) return null;
  return /^[0-9a-fA-F:.]+$/.test(v) && /[0-9]/.test(v) ? v.toLowerCase() : null;
}

/**
 * Client IP for rate limits (QA-08). The LEFT-most X-Forwarded-For entry is
 * whatever the client sent, so it is never used: rotating it would give an
 * attacker a fresh per-IP bucket on every request. In order:
 *
 *   1. On Vercel (`VERCEL` set): `x-vercel-forwarded-for`, which Vercel's edge
 *      sets itself and clients can't override.
 *   2. `x-real-ip`, which Vercel and the usual reverse proxies (nginx, Railway)
 *      overwrite with the address they saw.
 *   3. The RIGHT-most X-Forwarded-For entry: the address the proxy in front of
 *      us appended. Correct for one proxy hop.
 *   4. "unknown" (every such request shares one bucket).
 *
 * Without any proxy in front, every header is client-controlled; deploy behind one.
 */
export function clientIp(headers: HeaderGetter, env: Readonly<Record<string, string | undefined>> = process.env): string {
  if (env.VERCEL) {
    const vercel = cleanIp(headers.get("x-vercel-forwarded-for")?.split(",")[0]);
    if (vercel) return vercel;
  }
  const real = cleanIp(headers.get("x-real-ip"));
  if (real) return real;
  const fwd = headers.get("x-forwarded-for");
  if (fwd) {
    const parts = fwd.split(",");
    const last = cleanIp(parts[parts.length - 1]);
    if (last) return last;
  }
  return "unknown";
}
