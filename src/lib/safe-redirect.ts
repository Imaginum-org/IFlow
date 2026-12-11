/**
 * Only same-site paths are allowed as post-login destinations, so a crafted
 * link like /login?callbackUrl=https://evil.example can't bounce users off-site.
 *
 * Browsers strip tabs/newlines from URLs and treat "\" like "/", so "/<TAB>/evil.example"
 * or "/\evil.example" would become "//evil.example" (another site). Such values are
 * refused, and the result is checked by actually resolving it against a dummy origin.
 */
const AUTH_PAGES = /^\/(login|signup|forgot-password|reset-password)\//;
const PROBE_ORIGIN = "https://iflow.invalid";
// Control characters, space, DEL and backslash have no place in an in-app path.
const FORBIDDEN_CHARS = /[\u0000- \u007f\\]/;

export function safeCallbackUrl(raw: string | null | undefined, fallback = "/overview"): string {
  if (!raw || typeof raw !== "string" || raw.length > 2048) return fallback;
  if (FORBIDDEN_CHARS.test(raw)) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  let resolved: URL;
  try {
    resolved = new URL(raw, PROBE_ORIGIN);
  } catch {
    return fallback;
  }
  if (resolved.origin !== PROBE_ORIGIN) return fallback;
  // Never send people back to an auth page after signing in.
  if (AUTH_PAGES.test(`${resolved.pathname.toLowerCase().replace(/\/+$/, "")}/`)) return fallback;
  return `${resolved.pathname}${resolved.search}${resolved.hash}`;
}
