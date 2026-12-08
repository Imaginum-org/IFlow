import crypto from "crypto";

/**
 * One-time tokens for links in emails (invites, password reset, email
 * verification). Only the SHA-256 hash is stored, so a database leak does not
 * leak usable links.
 */
export function newToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export const HOUR = 60 * 60 * 1000;
export const DAY = 24 * HOUR;
