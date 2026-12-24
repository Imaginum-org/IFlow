import { basePrisma } from "@/lib/db/base";
import { rateLimitMode } from "@/lib/rate-limit";
import { emailConfigured } from "@/lib/email/send";
import { realtimeConfigured } from "@/lib/realtime-token";
import { log } from "@/lib/log";
import { healthTokenMatches } from "@/lib/health";
import { APP_VERSION } from "@/lib/version";

export const dynamic = "force-dynamic";

/** Which deploy is live: the commit (short) on Vercel, else the version number. */
function deployed(): string {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA;
  if (sha && /^[0-9a-f]{7,40}$/i.test(sha)) return sha.slice(0, 7);
  return APP_VERSION;
}

/**
 * Uptime check for monitors (e.g. UptimeRobot, Better Stack): 200 when the app
 * can reach its database, 503 when it can't. Public answer: { ok, db, ms?, version, release }:
 * `version` is the deployed commit, `release` IFlow's version number.
 * With header `x-health-token` equal to HEALTH_TOKEN (16+ characters; compared
 * in constant time) it also says how rate limits are kept and whether email and
 * realtime are configured. Never secrets, hostnames or error text.
 */
export async function GET(req: Request) {
  const started = Date.now();
  const detailed = healthTokenMatches(req.headers.get("x-health-token"), process.env.HEALTH_TOKEN);
  const info = {
    version: deployed(),
    release: APP_VERSION,
    ...(detailed
      ? { rateLimit: rateLimitMode(), email: emailConfigured(), realtime: realtimeConfigured() }
      : {}),
  };
  const headers = { "Cache-Control": "no-store" };
  try {
    await basePrisma.$queryRaw`SELECT 1`;
    return Response.json({ ok: true, db: "ok", ms: Date.now() - started, ...info }, { headers });
  } catch (error) {
    log.error("health.db_unreachable", { error });
    return Response.json({ ok: false, db: "unreachable", ...info }, { status: 503, headers });
  }
}
