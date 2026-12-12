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

/**
 * "notebook:<id>" → a wiki notebook (Yjs state in Postgres).
 * "inbox:<userId>" → one person's chat signals: no stored state, read-only, and the
 *   ticket's user must be that person. The web app pushes "something changed" signals
 *   (ids only, never message text) to it through POST /notify.
 * Only known kinds are accepted.
 */
export type DocumentRef = { kind: "notebook" | "inbox"; id: string };
export function parseDocumentName(name: string): DocumentRef | null {
  const m = /^(notebook|inbox):([a-z0-9]{10,40})$/i.exec(name);
  return m ? { kind: m[1]!.toLowerCase() as DocumentRef["kind"], id: m[2]! } : null;
}

/** The ticket that authorises POST /notify names this pseudo-document: the body's SHA-256, so a ticket can't be reused for another body. */
export function notifyDocName(body: string | Buffer): string {
  return `notify:${crypto.createHash("sha256").update(body).digest("hex")}`;
}

/** The web app's signals: who gets it and what it is. Only ids and short type names; anything else is refused. */
export type NotifyRequest = { users: string[]; event: Record<string, string> };
export function parseNotifyBody(body: string): NotifyRequest | null {
  let j: unknown;
  try {
    j = JSON.parse(body);
  } catch {
    return null;
  }
  const r = j as { users?: unknown; event?: unknown };
  if (!Array.isArray(r.users) || r.users.length === 0 || r.users.length > 1000) return null;
  if (!r.users.every((u) => typeof u === "string" && /^[a-z0-9]{10,40}$/i.test(u))) return null;
  if (!r.event || typeof r.event !== "object" || Array.isArray(r.event)) return null;
  const event: Record<string, string> = {};
  for (const [k, v] of Object.entries(r.event as Record<string, unknown>)) {
    if (!/^[a-z]{1,8}$/i.test(k) || typeof v !== "string" || v.length > 80) return null;
    event[k] = v;
  }
  if (!event.t) return null;
  return { users: [...new Set(r.users as string[])], event };
}

/**
 * Open connections outlive their 10-minute ticket. Every RECHECK interval the service
 * re-validates each connection whose ticket has expired (user still active, company
 * still allowed in, notebook still there) and closes it otherwise. A failed check
 * (database unreachable) also closes it: the editor keeps local edits and resyncs
 * when it reconnects with a fresh ticket.
 */
export type RecheckResult = "ok" | "revoked" | "error";

/** True when a connection's authorisation must be re-validated now. */
export function needsRecheck(validUntil: number, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  return !(validUntil > nowSeconds);
}

/** What to do with a connection after its recheck: keep it (with a new validity) or close it. */
export function afterRecheck(
  result: RecheckResult,
  nowSeconds: number,
  extendSeconds: number,
): { keep: true; validUntil: number } | { keep: false; reason: string } {
  if (result === "ok") return { keep: true, validUntil: nowSeconds + extendSeconds };
  return { keep: false, reason: result === "revoked" ? "access revoked" : "access check failed" };
}
