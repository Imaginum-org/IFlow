/**
 * Deletes a workspace for good (IFlow staff, after the 30-day grace: src/lib/platform/deletion.ts).
 *
 * Some foreign keys between company tables are RESTRICT (a ticket's board, a comment's author…),
 * so deleting the Organization row and relying on cascades can fail depending on the order
 * Postgres visits rows. Instead every company table is emptied for this company, children
 * before parents, in one transaction; the order comes from the schema itself (deletionOrder), so
 * a new table is covered without anyone remembering to add it. Then the Organization row goes,
 * and a DeletedWorkspace row records what was deleted.
 */
import { Prisma } from "@prisma/client";
import { basePrisma } from "@/lib/db/base";
import { log, logId } from "@/lib/log";
import { deleteInstallation, githubAppConfig } from "@/lib/github-app/client";

type Field = { name: string; kind: string; type: string; relationFromFields?: readonly string[] };
type Model = { name: string; dbName?: string | null; fields: readonly Field[] };

/** Company tables in an order that is safe to delete in: anything pointing at a table comes before it. */
export function deletionOrder(models: readonly Model[] = Prisma.dmmf.datamodel.models as unknown as Model[]): string[] {
  const tenant = models.filter((m) => m.fields.some((f) => f.name === "organizationId" && f.kind === "scalar"));
  const names = new Set(tenant.map((m) => m.name));
  // referencedBy[T] = tables with a foreign key to T (they must be emptied first).
  const referencedBy = new Map<string, Set<string>>(tenant.map((m) => [m.name, new Set<string>()]));
  for (const m of tenant) {
    for (const f of m.fields) {
      if (f.kind !== "object" || !f.relationFromFields?.length || f.type === m.name || !names.has(f.type)) continue;
      referencedBy.get(f.type)!.add(m.name);
    }
  }
  const order: string[] = [];
  const done = new Set<string>();
  while (done.size < tenant.length) {
    const ready = tenant.filter((m) => !done.has(m.name) && [...referencedBy.get(m.name)!].every((r) => done.has(r)));
    if (ready.length === 0) {
      const left = tenant.filter((m) => !done.has(m.name)).map((m) => m.name);
      throw new Error(`Company tables reference each other in a cycle: ${left.join(", ")}`);
    }
    for (const m of ready) {
      done.add(m.name);
      order.push(m.dbName ?? m.name);
    }
  }
  return order;
}

export async function purgeWorkspace(orgId: string, opts: { deletedById: string | null }): Promise<{ counts: Record<string, number> }> {
  const org = await basePrisma.organization.findUnique({
    where: { id: orgId },
    select: { id: true, name: true, slug: true, deletionScheduledAt: true, status: true },
  });
  if (!org) throw new Error("Workspace not found");
  if (org.status !== "CLOSED" || !org.deletionScheduledAt) throw new Error("This workspace isn't scheduled for deletion");

  const [members, projects, boards, tickets, notebooks, users, installs, scheduled] = await Promise.all([
    basePrisma.user.count({ where: { organizationId: orgId } }),
    basePrisma.project.count({ where: { organizationId: orgId } }),
    basePrisma.board.count({ where: { organizationId: orgId } }),
    basePrisma.ticket.count({ where: { organizationId: orgId } }),
    basePrisma.notebook.findMany({ where: { organizationId: orgId }, select: { id: true } }),
    basePrisma.user.findMany({ where: { organizationId: orgId }, select: { id: true } }),
    basePrisma.githubInstallation.findMany({ where: { organizationId: orgId }, select: { installationId: true } }),
    basePrisma.auditLog.findFirst({
      where: { organizationId: orgId, action: "workspace.deletion_scheduled" },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, meta: true },
    }),
  ]);
  const counts = { members, projects, boards, issues: tickets, notebooks: notebooks.length };

  // The IFlow app leaves their GitHub too (best effort: they can also remove it on GitHub).
  const cfg = githubAppConfig();
  if (cfg) {
    for (const i of installs) await deleteInstallation(cfg, i.installationId).catch(() => undefined);
  }

  const docIds = [...notebooks.map((n) => `notebook:${n.id}`), ...users.map((u) => `inbox:${u.id}`)];
  const staffId = (scheduled?.meta as { staffUserId?: string } | null)?.staffUserId ?? null;
  await basePrisma.$transaction(
    async (tx) => {
      for (const table of deletionOrder()) {
        await tx.$executeRawUnsafe(`DELETE FROM "${table.replace(/"/g, "")}" WHERE "organizationId" = $1`, orgId);
      }
      if (docIds.length) await tx.realtime_doc_store.deleteMany({ where: { id: { in: docIds } } });
      await tx.deletedWorkspace.create({
        data: {
          id: org.id,
          name: org.name,
          slug: org.slug,
          scheduledById: staffId,
          deletedById: opts.deletedById,
          scheduledAt: scheduled?.createdAt ?? org.deletionScheduledAt!,
          counts,
        },
      });
      await tx.organization.delete({ where: { id: orgId } });
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
  log.info("workspace.deleted", { org: logId(orgId), by: opts.deletedById ? "staff" : "daily-cleanup", ...counts });
  return { counts };
}
