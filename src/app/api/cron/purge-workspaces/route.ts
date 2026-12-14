/**
 * Daily clean-up (Vercel Cron, vercel.json): deletes workspaces whose 30-day deletion grace has
 * passed. Vercel sends `Authorization: Bearer $CRON_SECRET`; without CRON_SECRET set the route
 * does nothing, so staff then use "Delete now" in /platform.
 */
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { basePrisma } from "@/lib/db/base";
import { log, logId } from "@/lib/log";
import { purgeWorkspace } from "@/server/platform/purge";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16 || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  if (!authorized(req.headers.get("authorization"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const due = await basePrisma.organization.findMany({
    where: { status: "CLOSED", deletionScheduledAt: { lte: new Date() } },
    select: { id: true },
    orderBy: { deletionScheduledAt: "asc" },
    take: 5,
  });
  const deleted: string[] = [];
  for (const org of due) {
    try {
      await purgeWorkspace(org.id, { deletedById: null });
      deleted.push(org.id);
    } catch (error) {
      log.error("workspace.purge_failed", { error, org: logId(org.id) });
    }
  }
  return NextResponse.json({ due: due.length, deleted: deleted.length });
}
