/**
 * CSV of the audit log (Admins): GET /api/admin/audit?<the page's filters>. Newest first, at most
 * 5,000 rows. Formula-looking cells are neutralised (src/lib/audit-view.ts auditCsv).
 */
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { loadAudit, parseAuditFilters } from "@/lib/audit-query";
import { auditCsv } from "@/lib/audit-view";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (session.user.role !== "ADMIN") return NextResponse.json({ error: "not found" }, { status: 404 });
  const limit = await rateLimit(`audit-export:${session.user.id}`, 10, 60_000);
  if (!limit.ok) {
    return NextResponse.json({ error: "Too many downloads. Try again in a minute." }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } });
  }
  try {
    const { rows } = await loadAudit(parseAuditFilters(Object.fromEntries(req.nextUrl.searchParams)), { limit: 5000 });
    return new NextResponse(auditCsv(rows), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="iflow-audit-log-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    log.error("audit.export_failed", { error });
    return NextResponse.json({ error: "Couldn't build the file" }, { status: 500 });
  }
}
