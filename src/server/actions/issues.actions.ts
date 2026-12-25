"use server";

/** The next page of a list view (W3): same filters, same access rules as the page itself. */
import { z } from "zod";
import { auth } from "@/lib/auth";
import { toolRefusal } from "@/lib/authz/tools";
import { assertBoardAccess, BoardAccessError, viewerOf } from "@/lib/authz/boards";
import { parseFilters } from "@/lib/issues/filters";
import { listIssues, type IssueRow } from "@/lib/issues/query";
import { log } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };

export async function loadIssuePage(input: { boardId: string | null; query: string; offset: number }): Promise<Result<{ rows: IssueRow[]; hasMore: boolean }>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const parsed = z.object({ boardId: z.string().cuid().nullable(), query: z.string().max(2000), offset: z.number().int().min(0).max(5000) }).safeParse(input);
    if (!parsed.success) return { success: false, error: "Invalid request" };
    const viewer = viewerOf(session.user);
    const off = parsed.data.boardId ? null : toolRefusal(session.user, "issues");
    if (off) return off;
    if (parsed.data.boardId) await assertBoardAccess(viewer, parsed.data.boardId);
    const { rows, hasMore } = await listIssues({
      viewer,
      filters: parseFilters(new URLSearchParams(parsed.data.query)),
      scope: parsed.data.boardId ? { boardId: parsed.data.boardId } : {},
      offset: parsed.data.offset,
    });
    return { success: true, data: { rows, hasMore } };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("issues.page_failed", { error });
    return { success: false, error: "Couldn't load more issues" };
  }
}
