import crypto from "node:crypto";

/** Mirrors src/lib/realtime-token.ts in the web app (HS256 compact JWT). */
export type RealtimeClaims = { sub: string; org: string; doc: string; name: string; exp: number };

export class TokenError extends Error {}

export function verifyRealtimeToken(token: string, secret: string, nowSeconds = Math.floor(Date.now() / 1000)): RealtimeClaims {
  const parts = token.split(".");
  if (parts.length !== 3) throw new TokenError("malformed token");
  const [header, payload, sig] = parts as [string, string, string];
  const expected = crypto.createHmac("sha256", secret).update(`${header}.${payload}`).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) throw new TokenError("bad signature");
  let h: { alg?: string };
  let c: Partial<RealtimeClaims>;
  try {
    h = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
    c = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw new TokenError("malformed token");
  }
  if (h.alg !== "HS256") throw new TokenError("unexpected algorithm");
  if (typeof c.sub !== "string" || typeof c.org !== "string" || typeof c.doc !== "string" || typeof c.exp !== "number") {
    throw new TokenError("missing claims");
  }
  if (c.exp < nowSeconds) throw new TokenError("expired");
  return { sub: c.sub, org: c.org, doc: c.doc, name: typeof c.name === "string" ? c.name : "", exp: c.exp };
}

/** "notebook:<id>" → { kind, id }. Only known kinds are accepted. */
export function parseDocumentName(name: string): { kind: "notebook"; id: string } | null {
  const m = /^notebook:([a-z0-9]{10,40})$/i.exec(name);
  return m ? { kind: "notebook", id: m[1]! } : null;
}
