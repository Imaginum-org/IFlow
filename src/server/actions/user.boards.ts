"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { assertCanManageUser, StaffTargetError } from "@/lib/authz/staff";
import { log } from "@/lib/log";
import { audit } from "@/lib/audit";

const updateUserBoardsSchema = z.object({
  userId: z.string().cuid(),
  boardIds: z.array(z.string().cuid()).max(100),
});

export async function updateUserBoards({ userId, boardIds }: { userId: string, boardIds: string[] }) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return { success: false, error: "Unauthorized" };
  }

  const parsed = updateUserBoardsSchema.safeParse({ userId, boardIds });
  if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

  try {
    // Only set boards that actually exist (ignore stale ids instead of failing)
    const existingBoards = await prisma.board.findMany({
      where: { id: { in: Array.from(new Set(parsed.data.boardIds)) } },
      select: { id: true },
    });
    if (!(await assertCanManageUser(session.user.id!, parsed.data.userId))) return { success: false, error: "User not found" };

    // Set the exact list, and record what changed for the audit log.
    const before = await prisma.user.findUnique({
      where: { id: parsed.data.userId },
      select: { accessibleBoards: { select: { id: true, name: true } } },
    });
    const after = await prisma.user.update({
      where: { id: parsed.data.userId },
      data: {
        accessibleBoards: {
          set: existingBoards.map(b => ({ id: b.id }))
        }
      },
      select: { accessibleBoards: { select: { id: true, name: true } } },
    });
    const had = new Set((before?.accessibleBoards ?? []).map((b) => b.id));
    const has = new Set(after.accessibleBoards.map((b) => b.id));
    const added = after.accessibleBoards.filter((b) => !had.has(b.id)).map((b) => b.name);
    const removed = (before?.accessibleBoards ?? []).filter((b) => !has.has(b.id)).map((b) => b.name);
    if (added.length || removed.length) {
      await audit({ actorId: session.user.id!, action: "member.board_access_changed", targetType: "User", targetId: parsed.data.userId, meta: { added, removed } });
    }

    return { success: true };
  } catch (error: any) {
    if (error instanceof StaffTargetError) return { success: false, error: error.message };
    log.error("user.boards_update_failed", { error, actorId: session.user.id, targetUserId: parsed.data.userId });
    return { success: false, error: "Failed to update board access" };
  }
}
