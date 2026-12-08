import { basePrisma } from "@/lib/db/base";

export const dynamic = "force-dynamic";

/** Uptime check for monitors (e.g. UptimeRobot, Better Stack): 200 when the app can reach its database. */
export async function GET() {
  const started = Date.now();
  try {
    await basePrisma.$queryRaw`SELECT 1`;
    return Response.json({ ok: true, db: "ok", ms: Date.now() - started }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false, db: "unreachable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
