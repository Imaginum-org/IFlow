/**
 * Only same-site paths are allowed as post-login destinations, so a crafted
 * link like /login?callbackUrl=https://evil.example can't bounce users off-site.
 */
export function safeCallbackUrl(raw: string | null | undefined, fallback = "/overview"): string {
  if (!raw || typeof raw !== "string") return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  // Never send people back to an auth page after signing in.
  if (/^\/(login|signup|forgot-password|reset-password)(\/|\?|$)/.test(raw)) return fallback;
  return raw;
}
