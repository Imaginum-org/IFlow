"use server";

import type { ColumnCategory } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { assertBoardAccess, BoardAccessError, usersWithBoardAccessWhere, viewerOf } from "@/lib/authz/boards";
import { defaultCreateColumn } from "@/lib/columns";
import { issueKey } from "@/lib/board/keys";
import { isId } from "@/lib/validators";
import { log, logId } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };

export type CreateIssueOptions = {
  boardKey: string;
  columns: { id: string; name: string; category: ColumnCategory }[];
  defaultColumnId: string | null;
  /** Active people who can open the board: the only ones the issue can be given to. */
  people: { id: string; displayName: string; avatarColor: string }[];
  labels: { id: string; name: string; color: string }[];
  /** Epics on the board (most recently changed first), for the Epic field. */
  epics: { id: string; key: string; title: string }[];
};

/** Epics offered in the Create dialog; more can be picked later from the issue panel's search. */
const EPICS_OFFERED = 100;

/** What the Create dialog may offer for one board. Refused when the caller can't open it. */
export async function getCreateIssueOptions(input: { boardId: string }): Promise<Result<CreateIssueOptions>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const boardId = input?.boardId;
    if (!isId(boardId)) return { success: false, error: "Board not found" };
    await assertBoardAccess(viewerOf(session.user), boardId);

    const [board, columns, people, labels, epics] = await Promise.all([
      prisma.board.findUnique({ where: { id: boardId }, select: { key: true } }),
      prisma.column.findMany({ where: { boardId }, orderBy: { order: "asc" }, select: { id: true, name: true, category: true, order: true } }),
      prisma.user.findMany({
        where: { isActive: true, ...usersWithBoardAccessWhere(boardId) },
        select: { id: true, displayName: true, avatarColor: true },
        orderBy: { displayName: "asc" },
      }),
      prisma.label.findMany({ select: { id: true, name: true, color: true }, orderBy: { name: "asc" } }),
      prisma.ticket.findMany({
        where: { boardId, type: "EPIC" },
        select: { id: true, number: true, title: true },
        orderBy: { updatedAt: "desc" },
        take: EPICS_OFFERED,
      }),
    ]);
    if (!board) return { success: false, error: "Board not found" };
    return {
      success: true,
      data: {
        boardKey: board.key,
        columns: columns.map(({ id, name, category }) => ({ id, name, category })),
        defaultColumnId: defaultCreateColumn(columns)?.id ?? null,
        people,
        labels,
        epics: epics.map((e) => ({ id: e.id, key: issueKey(board.key, e.number), title: e.title })),
      },
    };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("issue.create_options_failed", { error, boardId: logId(input?.boardId) });
    return { success: false, error: "Couldn't load this board's settings" };
  }
}
