/**
 * Reading the audit log for the Admin page and its CSV export (same filters). Runs through the
 * scoped client, so an Admin only ever sees their own company's log.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AUDIT_CATEGORIES, isAuditCategory, type AuditCategory, type AuditRow } from "@/lib/audit-view";

export type AuditFilters = {
  category: AuditCategory | null;
  /** A user id, or "staff" for IFlow staff. */
  actor: string | null;
  /** YYYY-MM-DD, inclusive, in UTC. */
  from: string | null;
  to: string | null;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9_-]{8,40}$/i;

export function parseAuditFilters(sp: Record<string, string | string[] | undefined>): AuditFilters {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : null);
  const category = one("category");
  const actor = one("actor");
  const from = one("from");
  const to = one("to");
  return {
    category: isAuditCategory(category) ? category : null,
    actor: actor === "staff" || (actor && ID.test(actor)) ? actor : null,
    from: from && DATE.test(from) ? from : null,
    to: to && DATE.test(to) ? to : null,
  };
}

export function auditWhere(f: AuditFilters): Prisma.AuditLogWhereInput {
  const and: Prisma.AuditLogWhereInput[] = [];
  if (f.category) and.push({ OR: AUDIT_CATEGORIES[f.category].prefixes.map((p) => ({ action: { startsWith: p } })) });
  if (f.actor === "staff") and.push({ actorId: null });
  else if (f.actor) and.push({ actorId: f.actor });
  if (f.from) and.push({ createdAt: { gte: new Date(`${f.from}T00:00:00.000Z`) } });
  if (f.to) and.push({ createdAt: { lt: new Date(new Date(`${f.to}T00:00:00.000Z`).getTime() + 86_400_000) } });
  return and.length ? { AND: and } : {};
}

/** Cursor "<epoch ms>.<id>" of the last row shown; the next page starts after it. */
function cursorWhere(cursor: string | null): Prisma.AuditLogWhereInput | null {
  const m = cursor ? /^(\d{10,15})\.([a-z0-9_-]{8,40})$/i.exec(cursor) : null;
  if (!m) return null;
  const at = new Date(Number(m[1]));
  return { OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: m[2] } }] };
}

export async function loadAudit(f: AuditFilters, opts: { cursor?: string | null; limit: number }): Promise<{ rows: AuditRow[]; next: string | null }> {
  const after = cursorWhere(opts.cursor ?? null);
  const found = await prisma.auditLog.findMany({
    where: after ? { AND: [auditWhere(f), after] } : auditWhere(f),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: opts.limit + 1,
    select: {
      id: true,
      action: true,
      createdAt: true,
      actorId: true,
      targetType: true,
      targetId: true,
      meta: true,
      actor: { select: { displayName: true } },
    },
  });
  const page = found.slice(0, opts.limit);
  const userIds = [...new Set(page.filter((r) => r.targetType === "User" && r.targetId).map((r) => r.targetId!))];
  const targets = userIds.length ? await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, displayName: true } }) : [];
  const nameOf = new Map(targets.map((u) => [u.id, u.displayName]));
  const rows: AuditRow[] = page.map((r) => ({
    id: r.id,
    action: r.action,
    createdAt: r.createdAt,
    actorId: r.actorId,
    actorName: r.actor?.displayName ?? null,
    targetType: r.targetType,
    targetId: r.targetId,
    targetName: r.targetType === "User" && r.targetId ? (nameOf.get(r.targetId) ?? "a removed user") : null,
    meta: r.meta,
  }));
  const last = page[page.length - 1];
  return { rows, next: found.length > opts.limit && last ? `${last.createdAt.getTime()}.${last.id}` : null };
}
