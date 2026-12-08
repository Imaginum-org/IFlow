import { headers } from "next/headers";

/**
 * Absolute base URL for links in emails ("https://app.example.com").
 * Set APP_URL in production; otherwise it is derived from the request, which
 * is fine locally but can be spoofed via Host headers behind some proxies.
 */
export async function appUrl(): Promise<string> {
  const fromEnv = process.env.APP_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/+$/, "");
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    if (host) {
      const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
      return `${proto}://${host}`;
    }
  } catch {
    // outside a request
  }
  return "http://localhost:3000";
}
