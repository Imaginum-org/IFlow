/**
 * /api/health access to configuration details. Pure, tested in ./health.test.ts.
 */
import { createHash, timingSafeEqual } from "node:crypto";

/** HEALTH_TOKEN shorter than this is treated as unset (too easy to guess). */
export const MIN_HEALTH_TOKEN_LENGTH = 16;

/**
 * True when `provided` (the x-health-token header) equals `expected`
 * (HEALTH_TOKEN). Constant time: both sides are hashed first, so neither the
 * content nor the length leaks through timing. Unset or short expected → false.
 */
export function healthTokenMatches(provided: string | null | undefined, expected: string | undefined): boolean {
  if (!expected || expected.length < MIN_HEALTH_TOKEN_LENGTH) return false;
  if (typeof provided !== "string" || provided.length === 0 || provided.length > 1024) return false;
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
