"use server";

/**
 * Import from Jira (CSV) or Trello (JSON). The browser reads the file (src/lib/import/parse.ts),
 * the person maps statuses to columns and names to members, then the issues arrive here in
 * batches, parents first. Each issue remembers where it came from (Ticket.importedFrom), so
 * importing the same file again skips what's already in, and a batch that failed can be re-sent.
 *
 * Who: admins, and managers who can open the board (the same people who can change its setup).
 * Imports don't notify anyone or post in chat; one audit entry records the whole import.
 */
import { z } from "zod";
import { Prisma, type ColumnCategory, type TicketType } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { assertCanManageBoard, BoardAccessError, boardAccessWhere, viewerOf } from "@/lib/authz/boards";
import { parentProblem } from "@/lib/board/hierarchy";
import { log, logId } from "@/lib/log";
import type { ImportColumn, ImportMember } from "@/lib/import/mapping";

type Result<T> = { success: true; data: T } | { success: false; error: string };

const LABEL_COLORS = ["#0B6A80", "#007ACC", "#1EAE7C", "#C79A3D", "#D9713C", "#D1495B", "#9B59B6", "#EC6A52", "#0E9BD8", "#6E7681"];
const SOURCE_NAME = { jira: "Jira", trello: "Trello" } as const;

const iso = z.string().datetime().nullable();
const issueSchema = z.object({
  ref: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(255),
  description: z.string().max(5000).nullable(),
  type: z.enum(["EPIC", "STORY", "TASK", "BUG", "SUBTASK"]),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]),
  columnId: z.string().cuid(),
  assigneeId: z.string().cuid().nullable(),
  labels: z.array(z.string().trim().min(1).max(30)).max(20),
  dueDate: iso,
  storyPoints: z.number().int().min(0).max(1000).nullable(),
  parentRef: z.string().trim().max(100).nullable(),
  comments: z.array(z.object({ author: z.string().max(120).nullable(), body: z.string().min(1).max(2000), at: iso })).max(200),
  createdAt: iso,
  resolvedAt: iso,
});
const batchSchema = z.object({
  boardId: z.string().cuid(),
  source: z.enum(["jira", "trello"]),
  issues: z.array(issueSchema).min(1).max(100),
});
export type ImportBatchIssue = z.infer<typeof issueSchema>;

export type ImportTarget = { id: string; name: string; key: string; type: string; projectName: string; columns: (ImportColumn & { category: ColumnCategory })[] };

async function importer() {
  const session = await auth();
  if (!session?.user?.id) return null;
  if (session.user.role !== "ADMIN" && session.user.role !== "MANAGER") return null;
  return session;
}

/** Boards the person may import into, with their columns, and the members to match names to. */
export async function getImportOptions(): Promise<Result<{ boards: ImportTarget[]; members: ImportMember[] }>> {
  const session = await importer();
  if (!session) return { success: false, error: "Only admins and managers can import issues" };
  const [boards, members] = await Promise.all([
    prisma.board.findMany({
      where: boardAccessWhere(viewerOf(session.user)),
      select: {
        id: true,
        name: true,
        key: true,
        type: true,
        project: { select: { name: true } },
        columns: { select: { id: true, name: true, category: true, order: true }, orderBy: { order: "asc" } },
      },
      orderBy: [{ project: { name: "asc" } }, { name: "asc" }],
    }),
    prisma.user.findMany({ where: { isActive: true }, select: { id: true, displayName: true, email: true, username: true }, orderBy: { displayName: "asc" } }),
  ]);
  return {
    success: true,
    data: { boards: boards.map((b) => ({ id: b.id, name: b.name, key: b.key, type: b.type, projectName: b.project.name, columns: b.columns })), members },
  };
}

/** One batch of issues (up to 100), in parents-first order. Already imported ones are skipped. */
export async function importIssuesBatch(input: z.input<typeof batchSchema>): Promise<Result<{ created: number; skipped: number }>> {
  const session = await importer();
  if (!session) return { success: false, error: "Only admins and managers can import issues" };
  const parsed = batchSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: `Some issues couldn't be read (${parsed.error.errors[0]?.path.join(".") ?? "format"})` };
  const { boardId, source, issues } = parsed.data;
  try {
    await assertCanManageBoard(viewerOf(session.user), boardId);
    if (!(await rateLimit(`import:${session.user.id}`, 120, 10 * 60_000)).ok) {
      return { success: false, error: "That's a lot of importing at once. Wait a few minutes, then import the same file again: what's already in is skipped." };
    }
    const [board, columns] = await Promise.all([
      prisma.board.findUnique({ where: { id: boardId }, select: { id: true, department: true } }),
      prisma.column.findMany({ where: { boardId }, select: { id: true, category: true } }),
    ]);
    if (!board) return { success: false, error: "Board not found" };
    const columnById = new Map(columns.map((c) => [c.id, c]));
    if (issues.some((i) => !columnById.has(i.columnId))) {
      return { success: false, error: "A status is mapped to a column that's no longer on this board. Reload the page and try again." };
    }

    const from = (ref: string) => `${source}:${ref}`;
    const assigneeIds = [...new Set(issues.flatMap((i) => (i.assigneeId ? [i.assigneeId] : [])))];
    const parentRefs = [...new Set(issues.flatMap((i) => (i.parentRef ? [from(i.parentRef)] : [])))];
    const labelNames = [...new Set(issues.flatMap((i) => i.labels))];
    const [activeAssignees, existing, parents, orders] = await Promise.all([
      prisma.user.findMany({ where: { id: { in: assigneeIds }, isActive: true }, select: { id: true } }),
      prisma.ticket.findMany({ where: { importedFrom: { in: issues.map((i) => from(i.ref)) } }, select: { importedFrom: true } }),
      prisma.ticket.findMany({ where: { importedFrom: { in: parentRefs } }, select: { id: true, type: true, boardId: true, importedFrom: true } }),
      prisma.ticket.groupBy({ by: ["columnId"], where: { boardId }, _max: { order: true } }),
    ]);
    const okAssignee = new Set(activeAssignees.map((u) => u.id));
    const done = new Set(existing.map((t) => t.importedFrom));
    const parentByRef = new Map(parents.map((p) => [p.importedFrom!, p]));
    const nextOrder = new Map(orders.map((o) => [o.columnId, (o._max.order ?? -1) + 1]));

    // Labels are shared across the workspace: reuse ones with the same name, add the rest.
    if (labelNames.length) {
      const have = await prisma.label.findMany({ where: { name: { in: labelNames } }, select: { name: true } });
      const missing = labelNames.filter((n) => !have.some((h) => h.name === n));
      if (missing.length) {
        await prisma.label.createMany({ data: missing.map((name) => ({ name, color: LABEL_COLORS[name.length % LABEL_COLORS.length]! })), skipDuplicates: true });
      }
    }
    const labelId = new Map(
      labelNames.length ? (await prisma.label.findMany({ where: { name: { in: labelNames } }, select: { id: true, name: true } })).map((l) => [l.name, l.id]) : [],
    );

    const fmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    let created = 0;
    let skipped = 0;
    for (const issue of issues) {
      const importedFrom = from(issue.ref);
      if (done.has(importedFrom)) {
        skipped++;
        continue;
      }
      // Keep the parent only where IFlow's hierarchy allows it (same board, Epic › Story/Task/Bug › Sub-task).
      let type: TicketType = issue.type;
      const parent = issue.parentRef ? parentByRef.get(from(issue.parentRef)) : undefined;
      let parentId = parent && !parentProblem({ id: "new", type, boardId }, parent) ? parent.id : null;
      if (type === "SUBTASK" && !parentId) type = "TASK";
      if (type !== issue.type && parent && !parentProblem({ id: "new", type, boardId }, parent)) parentId = parent.id;

      const column = columnById.get(issue.columnId)!;
      const order = nextOrder.get(column.id) ?? 0;
      nextOrder.set(column.id, order + 1);
      const assigneeId = issue.assigneeId && okAssignee.has(issue.assigneeId) ? issue.assigneeId : null;
      const labels = issue.labels.flatMap((n) => (labelId.has(n) ? [{ id: labelId.get(n)! }] : []));
      try {
        const t = await prisma.$transaction(async (tx) => {
          const t = await tx.ticket.create({
            data: {
              boardId,
              columnId: column.id,
              title: issue.title,
              description: issue.description?.trim() || null,
              type,
              priority: issue.priority,
              department: board.department,
              order,
              createdById: session.user.id,
              assigneeId,
              parentId,
              importedFrom,
              storyPoints: issue.storyPoints,
              ...(issue.dueDate ? { dueDate: new Date(issue.dueDate) } : {}),
              ...(issue.createdAt ? { createdAt: new Date(issue.createdAt) } : {}),
              ...(column.category === "DONE" ? { completedAt: issue.resolvedAt ? new Date(issue.resolvedAt) : new Date() } : {}),
              ...(labels.length ? { labels: { connect: labels } } : {}),
            },
            select: { id: true, type: true, boardId: true },
          });
          if (assigneeId) await tx.ticketAssignee.create({ data: { ticketId: t.id, userId: assigneeId } });
          await tx.activityLog.create({ data: { ticketId: t.id, userId: session.user.id, action: "CREATED", via: source } });
          if (issue.comments.length) {
            await tx.comment.createMany({
              data: issue.comments.map((c) => {
                const who = c.author ?? "Someone";
                const when = c.at ? ` on ${fmt.format(new Date(c.at))}` : "";
                const body = `${who} wrote in ${SOURCE_NAME[source]}${when}:\n\n${c.body}`;
                return { ticketId: t.id, authorId: session.user.id, body: body.length > 2000 ? `${body.slice(0, 1999)}…` : body, ...(c.at ? { createdAt: new Date(c.at) } : {}) };
              }),
            });
          }
          return t;
        });
        parentByRef.set(importedFrom, { ...t, importedFrom });
        created++;
      } catch (e) {
        // Imported a moment ago by a parallel run of the same file.
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
          skipped++;
          continue;
        }
        throw e;
      }
    }
    return { success: true, data: { created, skipped } };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    log.error("import.batch_failed", { error, boardId: logId(input?.boardId) });
    return { success: false, error: "Some issues couldn't be imported. Import the same file again: what's already in is skipped." };
  }
}

/** Records the finished import in the audit log (one entry, however many batches). */
export async function finishImport(input: { boardId: string; source: "jira" | "trello"; created: number; skipped: number }): Promise<Result<void>> {
  const session = await importer();
  if (!session) return { success: false, error: "Only admins and managers can import issues" };
  const p = z
    .object({ boardId: z.string().cuid(), source: z.enum(["jira", "trello"]), created: z.number().int().min(0).max(100_000), skipped: z.number().int().min(0).max(100_000) })
    .safeParse(input);
  if (!p.success) return { success: false, error: "Check the import" };
  try {
    await assertCanManageBoard(viewerOf(session.user), p.data.boardId);
    const board = await prisma.board.findUnique({ where: { id: p.data.boardId }, select: { name: true } });
    await audit({
      actorId: session.user.id,
      action: "issues.imported",
      targetType: "Board",
      targetId: p.data.boardId,
      meta: { source: p.data.source, board: board?.name ?? null, created: p.data.created, skipped: p.data.skipped },
    });
    return { success: true, data: undefined };
  } catch (error) {
    if (error instanceof BoardAccessError) return { success: false, error: error.message };
    return { success: false, error: "Couldn't record the import" };
  }
}
