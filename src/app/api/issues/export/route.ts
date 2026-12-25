/**
 * CSV export of a filtered issue list (W3): GET /api/issues/export?<the list's filters>[&boardId=…].
 * Exports what the person could see in that list (ticketAccessWhere), at most EXPORT_LIMIT rows,
 * in the list's order. Rate limited per person; cells that a spreadsheet would run as a formula
 * are neutralised (src/lib/issues/csv.ts).
 */
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { hasTool, toolOffMessage } from "@/lib/tools";
import { assertBoardAccess, BoardAccessError, viewerOf } from "@/lib/authz/boards";
import { parseFilters } from "@/lib/issues/filters";
import { EXPORT_LIMIT, listIssues } from "@/lib/issues/query";
import { csvFileName, toCsv } from "@/lib/issues/csv";
import { rateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";

const TYPE: Record<string, string> = { EPIC: "Epic", STORY: "Story", TASK: "Task", BUG: "Bug", SUBTASK: "Sub-task" };
const PRIORITY: Record<string, string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High", URGENT: "Urgent" };
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "");

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const limit = await rateLimit(`export:${session.user.id}`, 10, 60_000);
  if (!limit.ok) {
    return NextResponse.json({ error: "Too many exports. Try again in a minute." }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } });
  }
  try {
    const viewer = viewerOf(session.user);
    const params = req.nextUrl.searchParams;
    const boardId = params.get("boardId");
    let fileBase = "issues";
    if (!boardId && !hasTool(session.user, "issues")) return NextResponse.json({ error: toolOffMessage("issues") }, { status: 403 });
    if (boardId) {
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(boardId)) return NextResponse.json({ error: "not found" }, { status: 404 });
      await assertBoardAccess(viewer, boardId);
      fileBase = (await prisma.board.findUnique({ where: { id: boardId }, select: { key: true } }))?.key ?? "issues";
    }
    const { rows } = await listIssues({ viewer, filters: parseFilters(params), scope: boardId ? { boardId } : {}, limit: EXPORT_LIMIT });
    const csv = toCsv(
      ["Key", "Type", "Title", "Status", "Priority", "Assignees", "Labels", "Story points", "Sprint", "Parent", "Board", "Due", "Created", "Updated"],
      rows.map((r) => [
        r.key,
        TYPE[r.type] ?? r.type,
        r.title,
        r.status.name,
        PRIORITY[r.priority] ?? r.priority,
        r.assignees.map((a) => a.displayName).join("; "),
        r.labels.map((l) => l.name).join("; "),
        r.storyPoints,
        r.sprint?.name ?? "",
        r.parentKey ?? "",
        r.board.name,
        day(r.dueDate),
        day(r.createdAt),
        day(r.updatedAt),
      ]),
    );
    // The BOM makes Excel read it as UTF-8 (names with accents, emoji in titles).
    return new NextResponse(`\uFEFF${csv}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${csvFileName(fileBase, new Date())}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        ...(rows.length >= EXPORT_LIMIT ? { "X-Export-Truncated": String(EXPORT_LIMIT) } : {}),
      },
    });
  } catch (error) {
    if (error instanceof BoardAccessError) return NextResponse.json({ error: "not found" }, { status: 404 });
    log.error("issues.export_failed", { error });
    return NextResponse.json({ error: "Couldn't export the issues" }, { status: 500 });
  }
}
