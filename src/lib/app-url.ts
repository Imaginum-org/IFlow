import { headers } from "next/headers";
import { log } from "./log";

/**
 * Absolute base URL for links in emails ("https://app.example.com").
 *
 * In production it comes ONLY from configuration (QA-09): APP_URL, else the
 * production domain Vercel itself sets (VERCEL_PROJECT_PRODUCTION_URL). It is
 * never built from the Host / X-Forwarded-Host headers there, because a
 * forged header would put an attacker's domain into password-reset and invite
 * links. With neither set it fails closed: AppUrlNotConfiguredError is thrown
 * and logged, and no link is sent.
 *
 * In development it falls back to the request's host, then localhost.
 */
export class AppUrlNotConfiguredError extends Error {
  constructor() {
    super("APP_URL is not set: email links can't be built safely. Set APP_URL to the app's public https address.");
    this.name = "AppUrlNotConfiguredError";
  }
}

type AppUrlEnv = { APP_URL?: string; VERCEL_PROJECT_PRODUCTION_URL?: string; NODE_ENV?: string };

/** An absolute http(s) origin, without a trailing slash, or null. */
function normaliseOrigin(raw: string | undefined, assumeHttps = false): string | null {
  const v = raw?.trim();
  if (!v) return null;
  try {
    const u = new URL(assumeHttps && !/^https?:\/\//i.test(v) ? `https://${v}` : v);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

/**
 * Pure part of appUrl, for tests. `readHost` is only consulted outside
 * production. Throws AppUrlNotConfiguredError in production when unconfigured.
 */
export function resolveAppUrl(env: AppUrlEnv, readHost: () => { host: string | null; proto: string | null } | null): string {
  const configured = normaliseOrigin(env.APP_URL) ?? normaliseOrigin(env.VERCEL_PROJECT_PRODUCTION_URL, true);
  if (configured) return configured;

  if (env.NODE_ENV === "production") throw new AppUrlNotConfiguredError();

  const req = readHost();
  if (req?.host && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(req.host)) {
    const proto = req.proto === "http" || req.proto === "https" ? req.proto : req.host.startsWith("localhost") ? "http" : "https";
    return `${proto}://${req.host}`;
  }
  return "http://localhost:3000";
}

let logged = false;

export async function appUrl(): Promise<string> {
  let reqHost: { host: string | null; proto: string | null } | null = null;
  if (process.env.NODE_ENV !== "production") {
    try {
      const h = await headers();
      reqHost = { host: h.get("x-forwarded-host") ?? h.get("host"), proto: h.get("x-forwarded-proto") };
    } catch {
      // outside a request
    }
  }
  try {
    return resolveAppUrl(process.env, () => reqHost);
  } catch (e) {
    if (e instanceof AppUrlNotConfiguredError && !logged) {
      logged = true;
      log.error("app_url.not_configured", { error: e });
    }
    throw e;
  }
}

/** What users see when links can't be built. */
export const APP_URL_UNAVAILABLE = "Email links aren't set up on this server yet, so nothing was sent. Please try again later.";

/** Like appUrl(), but returns null (already logged) instead of throwing when production isn't configured. */
export async function appUrlOrNull(): Promise<string | null> {
  try {
    return await appUrl();
  } catch (e) {
    if (e instanceof AppUrlNotConfiguredError) return null;
    throw e;
  }
}
