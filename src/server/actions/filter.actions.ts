"use server";

/**
 * Saved filters (W3): a name for a list view's query. Private ones are the owner's; shared ones
 * show to everyone who can open their board (or to the whole company for the all-issues list).
 * Only the owner (or an Admin) renames, shares or deletes one.
 */
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { assertBoardAccess, BoardAccessError, viewerOf } from "@/lib/authz/boards";
import { parseFilters, serializeFilters } from "@/lib/issues/filters";
import { log } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };
export type SavedFilterView = { id: string; name: string; query: string; shared: boolean; mine: boolean; ownerName: string };

const MAX_PER_PERSON = 50;
const id = z.string().cuid();
const name = z.string().trim().min(1, "Give the filter a name").max(60, "Filter names are at most 60 characters");

async function session() {
  const s = await auth();
  if (!s?.user?.id) throw new BoardAccessError("Unauthorized");
  return s;
}

/** The filters someone can use on a list: their own plus shared ones, for a board or for /issues. */
export async function listSavedFilters(input: { boardId: string | null }): Promise<Result<SavedFilterView[]>> {
  try {
    const s = await session();
    const boardId = input?.boardId ?? null;
    if (boardId !== null && !id.safeParse(boardId).success) return { success: false, error: "Board not found" };
    if (boardId) await assertBoardAccess(viewerOf(s.user), boardId);
    const rows = await prisma.savedFilter.findMany({
      where: { boardId, OR: [{ ownerId: s.user.id }, { shared: true }] },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, query: true, shared: true, ownerId: true, owner: { select: { displayName: true } } },
      take: 200,
    });
    return {
      success: true,
      data: rows.map((r) => ({ id: r.id, name: r.name, query: r.query, shared: r.shared, mine: r.ownerId === s.user.id, ownerName: r.owner.displayName })),
    };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("filters.list_failed", { error });
    return { success: false, error: "Couldn't load saved filters" };
  }
}

export async function saveFilter(input: { boardId: string | null; name: string; query: string; shared: boolean }): Promise<Result<SavedFilterView>> {
  try {
    const s = await session();
    const parsed = z.object({ boardId: id.nullable(), name, query: z.string().max(2000), shared: z.boolean() }).safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { boardId, shared } = parsed.data;
    if (boardId) await assertBoardAccess(viewerOf(s.user), boardId);
    // Stored in the one stable form, with anything unknown dropped.
    const query = serializeFilters(parseFilters(new URLSearchParams(parsed.data.query)));
    if ((await prisma.savedFilter.count({ where: { ownerId: s.user.id } })) >= MAX_PER_PERSON) {
      return { success: false, error: `You can save up to ${MAX_PER_PERSON} filters. Delete one first.` };
    }
    const row = await prisma.savedFilter.create({ data: { ownerId: s.user.id, boardId, name: parsed.data.name, query, shared } });
    return {
      success: true,
      data: { id: row.id, name: row.name, query: row.query, shared: row.shared, mine: true, ownerName: s.user.displayName ?? "You" },
    };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("filters.save_failed", { error });
    return { success: false, error: "Couldn't save the filter" };
  }
}

async function ownFilter(filterId: string) {
  const s = await session();
  if (!id.safeParse(filterId).success) throw new BoardAccessError("Filter not found");
  const row = await prisma.savedFilter.findUnique({ where: { id: filterId }, select: { id: true, ownerId: true, boardId: true, shared: true } });
  // Admins can tidy up shared filters; private ones stay their owner's.
  if (!row || (row.ownerId !== s.user.id && !(s.user.role === "ADMIN" && row.shared))) throw new BoardAccessError("Filter not found");
  return { s, row };
}

export async function updateSavedFilter(input: { filterId: string; name?: string; shared?: boolean; query?: string }): Promise<Result<{ id: string }>> {
  try {
    const { row } = await ownFilter(input?.filterId);
    const parsed = z.object({ name: name.optional(), shared: z.boolean().optional(), query: z.string().max(2000).optional() }).safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    await prisma.savedFilter.update({
      where: { id: row.id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.shared !== undefined ? { shared: parsed.data.shared } : {}),
        ...(parsed.data.query !== undefined ? { query: serializeFilters(parseFilters(new URLSearchParams(parsed.data.query))) } : {}),
      },
    });
    return { success: true, data: { id: row.id } };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("filters.update_failed", { error });
    return { success: false, error: "Couldn't update the filter" };
  }
}

export async function deleteSavedFilter(input: { filterId: string }): Promise<Result<{ id: string }>> {
  try {
    const { row } = await ownFilter(input?.filterId);
    await prisma.savedFilter.delete({ where: { id: row.id } });
    return { success: true, data: { id: row.id } };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("filters.delete_failed", { error });
    return { success: false, error: "Couldn't delete the filter" };
  }
}
