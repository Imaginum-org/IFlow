"use server";

/**
 * W2: links between issues, watching, and finding a parent. Hierarchy rules live in
 * src/lib/board/hierarchy.ts, link directions in src/lib/board/links.ts.
 */
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activity";
import { addTicketLinkSchema, removeTicketLinkSchema, watchTicketSchema } from "@/lib/validators";
import { assertBoardAccess, assertTicketAccess, BoardAccessError, ticketAccessWhere, viewerOf } from "@/lib/authz/boards";
import { issueKey, parseIssueKey } from "@/lib/board/keys";
import { allowedParentTypes } from "@/lib/board/hierarchy";
import { LINK_KIND_LABEL, linkFromSide, storedLink, type LinkKind } from "@/lib/board/links";
import { log, logId } from "@/lib/log";
import { rateLimit } from "@/lib/rate-limit";
import { Prisma, type TicketType } from "@prisma/client";
import { z } from "zod";

type Result<T> = { success: true; data: T } | { success: false; error: string };

/** At most this many links on one issue: plenty for real work, and keeps the panel readable. */
const MAX_LINKS = 50;

async function sessionUser() {
  const session = await auth();
  if (!session?.user?.id) throw new BoardAccessError("Unauthorized");
  return session.user;
}

const keySelect = { id: true, number: true, board: { select: { key: true } } } as const;

/**
 * Links this issue to another, which the caller must also be able to open (found by key; an
 * issue they can't see gives the same answer as one that doesn't exist). Logged on both issues.
 */
export async function addTicketLink(input: { ticketId: string; kind: LinkKind; otherKey: string }): Promise<Result<{ id: string }>> {
  try {
    const user = await sessionUser();
    const parsed = addTicketLinkSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { ticketId, kind } = parsed.data;
    const viewer = viewerOf(user);
    await assertTicketAccess(viewer, ticketId);

    const key = parseIssueKey(parsed.data.otherKey);
    const notFound = `No issue ${parsed.data.otherKey.toUpperCase()} that you can open`;
    if (!key) return { success: false, error: "Type an issue key, like DEV-12" };
    const candidates = await prisma.ticket.findMany({
      where: {
        AND: [
          ticketAccessWhere(viewer),
          { number: key.number },
          { board: { OR: [{ key: key.boardKey }, { previousKeys: { has: key.boardKey } }] } },
        ],
      },
      select: keySelect,
      take: 2,
    });
    // A board's current key wins over another board's old one (as /browse does).
    const other = candidates.find((c) => c.board.key === key.boardKey) ?? candidates[0];
    if (!other) return { success: false, error: notFound };
    if (other.id === ticketId) return { success: false, error: "An issue can't be linked to itself" };

    const self = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { ...keySelect, _count: { select: { linksFrom: true, linksTo: true } } } });
    if (!self) return { success: false, error: "Issue not found" };
    if (self._count.linksFrom + self._count.linksTo >= MAX_LINKS) return { success: false, error: `An issue can have at most ${MAX_LINKS} links` };

    const row = storedLink(kind, ticketId, other.id);
    const selfKey = issueKey(self.board.key, self.number);
    const otherKey = issueKey(other.board.key, other.number);
    try {
      const link = await prisma.$transaction(async (tx) => {
        const created = await tx.ticketLink.create({ data: row });
        await logActivity(tx, { ticketId, userId: user.id, action: "LINK_ADDED", toValue: `${LINK_KIND_LABEL[kind]} ${otherKey}` });
        const back = linkFromSide(row, other.id).kind;
        await logActivity(tx, { ticketId: other.id, userId: user.id, action: "LINK_ADDED", toValue: `${LINK_KIND_LABEL[back]} ${selfKey}` });
        return created;
      });
      return { success: true, data: { id: link.id } };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        return { success: false, error: `This issue already ${LINK_KIND_LABEL[kind]} ${otherKey}` };
      }
      throw e;
    }
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("ticket.link_add_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Couldn't add the link" };
  }
}

/**
 * Removes a link from this issue's side. Allowed even when the other end is hidden from the
 * caller (they see it as "Restricted"): it reveals nothing about that issue.
 */
export async function removeTicketLink(input: { ticketId: string; linkId: string }): Promise<Result<void>> {
  try {
    const user = await sessionUser();
    const parsed = removeTicketLinkSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { ticketId, linkId } = parsed.data;
    await assertTicketAccess(viewerOf(user), ticketId);

    const link = await prisma.ticketLink.findFirst({
      where: { id: linkId, OR: [{ fromId: ticketId }, { toId: ticketId }] },
      select: { id: true, type: true, fromId: true, toId: true, from: { select: keySelect }, to: { select: keySelect } },
    });
    if (!link) return { success: false, error: "That link isn't on this issue (it may have been removed)" };
    const { kind, otherId } = linkFromSide(link, ticketId);
    const selfEnd = link.fromId === ticketId ? link.from : link.to;
    const otherEnd = link.fromId === ticketId ? link.to : link.from;
    await prisma.$transaction(async (tx) => {
      await tx.ticketLink.delete({ where: { id: link.id } });
      await logActivity(tx, {
        ticketId,
        userId: user.id,
        action: "LINK_REMOVED",
        fromValue: `${LINK_KIND_LABEL[kind]} ${issueKey(otherEnd.board.key, otherEnd.number)}`,
      });
      await logActivity(tx, {
        ticketId: otherId,
        userId: user.id,
        action: "LINK_REMOVED",
        fromValue: `${LINK_KIND_LABEL[linkFromSide(link, otherId).kind]} ${issueKey(selfEnd.board.key, selfEnd.number)}`,
      });
    });
    return { success: true, data: undefined };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("ticket.link_remove_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Couldn't remove the link" };
  }
}

/** Starts or stops watching an issue the caller can open. */
export async function setWatching(input: { ticketId: string; watching: boolean }): Promise<Result<{ watching: boolean }>> {
  try {
    const user = await sessionUser();
    const parsed = watchTicketSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { ticketId, watching } = parsed.data;
    await assertTicketAccess(viewerOf(user), ticketId);
    if (watching) {
      await prisma.ticketWatcher.createMany({ data: [{ ticketId, userId: user.id }], skipDuplicates: true });
    } else {
      await prisma.ticketWatcher.deleteMany({ where: { ticketId, userId: user.id } });
    }
    return { success: true, data: { watching } };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("ticket.watch_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Couldn't change watching" };
  }
}

export type ParentCandidate = { id: string; key: string; title: string; type: TicketType };

const candidatesSchema = z.object({
  ticketId: z.string().cuid(),
  q: z.string().trim().max(120).optional(),
});

/**
 * Issues on the same board that could be this issue's parent (epics for a story/task/bug;
 * a story/task/bug for a sub-task), matching `q` by title or number, most recently changed first.
 */
export async function findParentCandidates(input: { ticketId: string; q?: string }): Promise<Result<ParentCandidate[]>> {
  try {
    const user = await sessionUser();
    const parsed = candidatesSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { ticketId } = parsed.data;
    const q = parsed.data.q ?? "";
    if (!(await rateLimit(`parent-search:user:${user.id}`, 60, 60_000)).ok) {
      return { success: false, error: "Searching too fast. Wait a moment and try again." };
    }
    const viewer = viewerOf(user);
    await assertTicketAccess(viewer, ticketId);
    const self = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { type: true, boardId: true } });
    if (!self) return { success: false, error: "Issue not found" };
    await assertBoardAccess(viewer, self.boardId);
    const types = allowedParentTypes(self.type);
    if (types.length === 0) return { success: true, data: [] };

    const number = /^\d+$/.test(q) ? Number(q) : parseIssueKey(q)?.number;
    const rows = await prisma.ticket.findMany({
      where: {
        boardId: self.boardId,
        id: { not: ticketId },
        type: { in: [...types] },
        ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" as const } }, ...(number ? [{ number }] : [])] } : {}),
      },
      select: { id: true, number: true, title: true, type: true, board: { select: { key: true } } },
      orderBy: { updatedAt: "desc" },
      take: 20,
    });
    return { success: true, data: rows.map((r) => ({ id: r.id, key: issueKey(r.board.key, r.number), title: r.title, type: r.type })) };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("ticket.parent_candidates_failed", { error, ticketId: logId(input?.ticketId) });
    return { success: false, error: "Couldn't load issues" };
  }
}
