"use server";

/** Starred boards: listed first in the person's sidebar (Jira's starred projects and boards). */
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { assertBoardAccess, BoardAccessError, viewerOf } from "@/lib/authz/boards";
import { log, logId } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };

export async function setBoardStar(input: { boardId: string; starred: boolean }): Promise<Result<{ starred: boolean }>> {
  try {
    const parsed = z.object({ boardId: z.string().cuid(), starred: z.boolean() }).safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const { boardId, starred } = parsed.data;
    await assertBoardAccess(viewerOf(session.user), boardId);
    if (starred) {
      await prisma.boardStar.upsert({
        where: { userId_boardId: { userId: session.user.id, boardId } },
        create: { userId: session.user.id, boardId },
        update: {},
      });
    } else {
      await prisma.boardStar.deleteMany({ where: { userId: session.user.id, boardId } });
    }
    // The sidebar is rendered by the app layout.
    revalidatePath("/", "layout");
    return { success: true, data: { starred } };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("board.star_failed", { error, boardId: logId(input?.boardId) });
    return { success: false, error: "Couldn't change the star" };
  }
}
