import crypto from "crypto";

/**
 * Short-lived tickets for the realtime service (services/realtime). A ticket
 * names exactly one document and one organization; the service checks the
 * signature with the shared REALTIME_SECRET and refuses any other document.
 * Format: compact JWT, HS256 (verified the same way in services/realtime/src/token.ts).
 */
export type RealtimeClaims = {
  sub: string; // user id
  org: string; // organization id
  doc: string; // e.g. "notebook:<id>"
  name: string;
  exp: number; // seconds since epoch
};

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

export function realtimeConfigured(): boolean {
  return !!process.env.REALTIME_SECRET && !!process.env.NEXT_PUBLIC_REALTIME_URL;
}

export function signRealtimeToken(claims: Omit<RealtimeClaims, "exp">, ttlSeconds = 10 * 60): string {
  const secret = process.env.REALTIME_SECRET;
  if (!secret || secret.length < 32) throw new Error("REALTIME_SECRET must be set (32+ characters)");
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({ ...claims, exp: Math.floor(Date.now() / 1000) + ttlSeconds }));
  const sig = crypto.createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${sig}`;
}
