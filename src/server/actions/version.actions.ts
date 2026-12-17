"use server";

/**
 * Releases (Jira's versions): named milestones a board's issues ship in. Admins and managers
 * create, edit, release, archive and delete them; anyone on the board sets an issue's release
 * (setFixVersion in planning.actions.ts). Releasing can move the unfinished issues to another
 * release, as Jira asks.
 */
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activity";
import { assertBoardAccess, assertCanManageBoard, BoardAccessError, viewerOf } from "@/lib/authz/boards";
import { log, logId } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };

/** At most this many releases per board, archived ones included. */
const MAX_VERSIONS = 200;

const dateOrNull = z.string().datetime().nullable().optional();
const fields = {
  name: z.string().trim().min(1, "Give the release a name").max(60, "Keep the name under 60 characters"),
  description: z.string().trim().max(500, "Keep the description under 500 characters").nullable().optional(),
  startDate: dateOrNull,
  releaseDate: dateOrNull,
};
const createSchema = z.object({ boardId: z.string().cuid(), ...fields });
const updateSchema = z.object({ versionId: z.string().cuid(), ...fields });
const releaseSchema = z.object({ versionId: z.string().cuid(), moveUnfinishedTo: z.string().cuid().nullable().optional() });
const idSchema = z.object({ versionId: z.string().cuid() });

async function manager(boardId: string) {
  const session = await auth();
  if (!session?.user?.id) throw new BoardAccessError("Unauthorized");
  await assertCanManageBoard(viewerOf(session.user), boardId);
  return session.user;
}

async function versionBoard(versionId: string) {
  const v = await prisma.version.findUnique({ where: { id: versionId }, select: { id: true, boardId: true, name: true, status: true, releaseDate: true } });
  if (!v) throw new BoardAccessError("Release not found");
  return v;
}

const toDate = (v: string | null | undefined) => (v === undefined ? undefined : v === null ? null : new Date(v));

function failure(error: unknown, event: string, id: string | undefined, message: string): { success: false; error: string } {
  if (error instanceof BoardAccessError) return { success: false, error: error.message };
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    return { success: false, error: "This board already has a release with that name" };
  }
  log.error(event, { error, versionId: logId(id) });
  return { success: false, error: message };
}

export async function createVersion(input: z.input<typeof createSchema>): Promise<Result<{ id: string }>> {
  try {
    const parsed = createSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { boardId, name, description } = parsed.data;
    await manager(boardId);
    if ((await prisma.version.count({ where: { boardId } })) >= MAX_VERSIONS) {
      return { success: false, error: `A board can have at most ${MAX_VERSIONS} releases. Delete old ones first.` };
    }
    const startDate = toDate(parsed.data.startDate) ?? null;
    const releaseDate = toDate(parsed.data.releaseDate) ?? null;
    if (startDate && releaseDate && startDate > releaseDate) return { success: false, error: "The start date is after the release date" };
    const v = await prisma.version.create({ data: { boardId, name, description: description || null, startDate, releaseDate }, select: { id: true } });
    return { success: true, data: v };
  } catch (error) {
    return failure(error, "version.create_failed", undefined, "Couldn't create the release");
  }
}

export async function updateVersion(input: z.input<typeof updateSchema>): Promise<Result<{ id: string }>> {
  try {
    const parsed = updateSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const v = await versionBoard(parsed.data.versionId);
    await manager(v.boardId);
    const startDate = toDate(parsed.data.startDate);
    const releaseDate = toDate(parsed.data.releaseDate);
    if (startDate && releaseDate && startDate > releaseDate) return { success: false, error: "The start date is after the release date" };
    await prisma.version.update({
      where: { id: v.id },
      data: {
        name: parsed.data.name,
        description: parsed.data.description === undefined ? undefined : parsed.data.description || null,
        startDate,
        releaseDate,
      },
    });
    return { success: true, data: { id: v.id } };
  } catch (error) {
    return failure(error, "version.update_failed", input?.versionId, "Couldn't save the release");
  }
}

/**
 * Marks a release as shipped. Issues in it that aren't done can move to another unreleased
 * release of the board, or stay (Jira's choice when releasing).
 */
export async function releaseVersion(input: { versionId: string; moveUnfinishedTo?: string | null }): Promise<Result<{ moved: number }>> {
  try {
    const parsed = releaseSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const v = await versionBoard(parsed.data.versionId);
    const user = await manager(v.boardId);
    if (v.status === "RELEASED") return { success: false, error: "This release is already out" };
    const target = parsed.data.moveUnfinishedTo
      ? await prisma.version.findFirst({ where: { id: parsed.data.moveUnfinishedTo, boardId: v.boardId, status: "UNRELEASED", NOT: { id: v.id } }, select: { id: true, name: true } })
      : null;
    if (parsed.data.moveUnfinishedTo && !target) return { success: false, error: "Pick an unreleased release of this board to move the unfinished issues to" };

    const moved = await prisma.$transaction(async (tx) => {
      let count = 0;
      if (target) {
        const open = await tx.ticket.findMany({ where: { fixVersionId: v.id, column: { category: { not: "DONE" } } }, select: { id: true } });
        if (open.length) {
          await tx.ticket.updateMany({ where: { id: { in: open.map((t) => t.id) } }, data: { fixVersionId: target.id, lastActivityAt: new Date() } });
          for (const t of open) await logActivity(tx, { ticketId: t.id, userId: user.id, action: "VERSION_CHANGED", fromValue: v.name, toValue: target.name });
          count = open.length;
        }
      }
      // Released without a planned date: today is its release date (as in Jira).
      const now = new Date();
      await tx.version.update({ where: { id: v.id }, data: { status: "RELEASED", releasedAt: now, ...(!v.releaseDate && { releaseDate: now }) } });
      return count;
    });
    return { success: true, data: { moved } };
  } catch (error) {
    return failure(error, "version.release_failed", input?.versionId, "Couldn't release it");
  }
}

/** Back to unreleased (a release that went out by mistake), or archived and back. */
export async function setVersionStatus(input: { versionId: string; status: "UNRELEASED" | "ARCHIVED" }): Promise<Result<{ id: string }>> {
  try {
    const parsed = z.object({ versionId: z.string().cuid(), status: z.enum(["UNRELEASED", "ARCHIVED"]) }).safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const v = await versionBoard(parsed.data.versionId);
    await manager(v.boardId);
    await prisma.version.update({
      where: { id: v.id },
      data: { status: parsed.data.status, ...(parsed.data.status === "UNRELEASED" && { releasedAt: null }) },
    });
    return { success: true, data: { id: v.id } };
  } catch (error) {
    return failure(error, "version.status_failed", input?.versionId, "Couldn't change the release");
  }
}

/** Deletes a release; its issues keep everything else and simply have no release. */
export async function deleteVersion(input: { versionId: string }): Promise<Result<{ id: string }>> {
  try {
    const parsed = idSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const v = await versionBoard(parsed.data.versionId);
    await manager(v.boardId);
    await prisma.version.delete({ where: { id: v.id } });
    return { success: true, data: { id: v.id } };
  } catch (error) {
    return failure(error, "version.delete_failed", input?.versionId, "Couldn't delete the release");
  }
}

export type VersionIssue = { id: string; key: string; title: string; type: string; priority: string; status: string; category: string; assignee: { displayName: string; avatarColor: string } | null };

/** The issues in a release (for its row on the Releases tab), newest key first; anyone on the board. */
export async function getVersionIssues(input: { versionId: string }): Promise<Result<VersionIssue[]>> {
  try {
    const parsed = idSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    const v = await versionBoard(parsed.data.versionId);
    await assertBoardAccess(viewerOf(session.user), v.boardId);
    const rows = await prisma.ticket.findMany({
      where: { fixVersionId: v.id },
      orderBy: { number: "desc" },
      take: 200,
      select: {
        id: true,
        number: true,
        title: true,
        type: true,
        priority: true,
        board: { select: { key: true } },
        column: { select: { name: true, category: true } },
        assignee: { select: { displayName: true, avatarColor: true } },
      },
    });
    return {
      success: true,
      data: rows.map((r) => ({ id: r.id, key: `${r.board.key}-${r.number}`, title: r.title, type: r.type, priority: r.priority, status: r.column.name, category: r.column.category, assignee: r.assignee })),
    };
  } catch (error) {
    return failure(error, "version.issues_failed", input?.versionId, "Couldn't load the release's issues");
  }
}
