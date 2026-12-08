import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { realtimeConfigured, signRealtimeToken } from "@/lib/realtime-token";

export const dynamic = "force-dynamic";

/**
 * GET /api/realtime/token?notebookId=...
 * Returns a 10-minute ticket for one wiki notebook, only if it belongs to the
 * signed-in user's company (the scoped client returns nothing otherwise).
 */
export async function GET(req: Request) {
  const noStore = { "Cache-Control": "no-store" };
  if (!realtimeConfigured()) return Response.json({ error: "realtime_not_configured" }, { status: 503, headers: noStore });
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "unauthorized" }, { status: 401, headers: noStore });

  const notebookId = new URL(req.url).searchParams.get("notebookId") ?? "";
  if (!/^[a-z0-9]{10,40}$/i.test(notebookId)) return Response.json({ error: "bad_request" }, { status: 400, headers: noStore });
  const notebook = await prisma.notebook.findUnique({ where: { id: notebookId }, select: { id: true } });
  if (!notebook) return Response.json({ error: "not_found" }, { status: 404, headers: noStore });

  const token = signRealtimeToken({
    sub: session.user.id,
    org: session.user.orgId,
    doc: `notebook:${notebook.id}`,
    name: session.user.displayName,
  });
  return Response.json({ token }, { headers: noStore });
}
