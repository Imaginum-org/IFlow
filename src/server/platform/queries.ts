import { basePrisma } from "@/lib/db/base";

/** Cross-company reads for the IFlow staff console. Callers must run requirePlatformAdmin() first. */

export async function listWorkspaces() {
  const now = new Date();
  const [orgs, activeCounts, inviteCounts, ticketCounts] = await Promise.all([
    basePrisma.organization.findMany({ orderBy: { createdAt: "desc" } }),
    basePrisma.user.groupBy({ by: ["organizationId"], where: { isActive: true }, _count: { _all: true }, _max: { lastSeenAt: true } }),
    basePrisma.invitation.groupBy({ by: ["organizationId"], where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: now } }, _count: { _all: true } }),
    basePrisma.ticket.groupBy({ by: ["organizationId"], _count: { _all: true } }),
  ]);
  const active = new Map(activeCounts.map((r) => [r.organizationId, r]));
  const invites = new Map(inviteCounts.map((r) => [r.organizationId, r._count._all]));
  const tickets = new Map(ticketCounts.map((r) => [r.organizationId, r._count._all]));
  return orgs.map((o) => ({
    ...o,
    members: active.get(o.id)?._count._all ?? 0,
    lastSeenAt: active.get(o.id)?._max.lastSeenAt ?? null,
    pendingInvites: invites.get(o.id) ?? 0,
    tickets: tickets.get(o.id) ?? 0,
  }));
}

export async function getWorkspace(orgId: string) {
  const org = await basePrisma.organization.findUnique({ where: { id: orgId } });
  if (!org) return null;
  const [members, invites, audit, counts] = await Promise.all([
    basePrisma.user.findMany({
      where: { organizationId: orgId },
      orderBy: [{ isActive: "desc" }, { role: "asc" }, { displayName: "asc" }],
      select: { id: true, displayName: true, username: true, email: true, role: true, isActive: true, lastSeenAt: true, emailVerifiedAt: true, createdAt: true },
    }),
    basePrisma.invitation.findMany({
      where: { organizationId: orgId, acceptedAt: null, revokedAt: null },
      orderBy: { createdAt: "desc" },
      select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
    }),
    basePrisma.auditLog.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, action: true, createdAt: true, targetType: true, meta: true, actor: { select: { displayName: true } } },
    }),
    Promise.all([
      basePrisma.project.count({ where: { organizationId: orgId } }),
      basePrisma.board.count({ where: { organizationId: orgId } }),
      basePrisma.ticket.count({ where: { organizationId: orgId } }),
      basePrisma.notebook.count({ where: { organizationId: orgId } }),
      basePrisma.trackerPage.count({ where: { organizationId: orgId } }),
    ]),
  ]);
  const [projects, boards, tickets, notebooks, trackerPages] = counts;
  return { org, members, invites, audit, usage: { projects, boards, tickets, notebooks, trackerPages } };
}

export async function listSalesLeads() {
  return basePrisma.salesLead.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
}
