import { getCachedSession, getCachedActiveProject } from "@/lib/queries";
import { prisma } from "@/lib/prisma";
import type { Metadata } from "next";
import { PeopleClient } from "./PeopleClient";
import { getSeatUsage } from "@/lib/seats";
import { boardAccessWhere, ticketAccessWhere, viewerOf } from "@/lib/authz/boards";
import { ToolClosed } from "@/components/shared/ToolClosed";
import { toolIsClosed } from "@/lib/authz/tools";

export const metadata: Metadata = { title: "People - IFlow" };

export default async function PeoplePage() {
  if (await toolIsClosed("people")) return <ToolClosed tool="people" />;
  const session = await getCachedSession();
  if (!session?.user) return null;

  const activeProject = await getCachedActiveProject();
  if (!activeProject) return <div>No active project</div>;

  // Every count below only covers tickets the viewer may see (board access, or
  // assigned to them); Admins see everything (both helpers return {} for them).
  const viewer = viewerOf(session.user);
  const projectTickets = { AND: [{ board: { projectId: activeProject.id } }, ticketAccessWhere(viewer)] };
  const visibleBoards = boardAccessWhere(viewer);

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  // All 4 queries run simultaneously instead of sequentially
  const [users, allBoards, completedThisMonth, completedWithDueDates] = await Promise.all([
    prisma.user.findMany({
      where: { isActive: true },
      include: {
        _count: {
          select: {
            ticketsAssigned: {
              where: { completedAt: null, ...projectTickets },
            },
          },
        },
        activityLogs: {
          where: { ticket: projectTickets },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { createdAt: true },
        },
        accessibleBoards: { where: visibleBoards, select: { id: true } }
      },
      orderBy: { displayName: "asc" },
    }),
    prisma.board.findMany({
      where: { projectId: activeProject.id, ...visibleBoards },
      select: { id: true, name: true },
      orderBy: { createdAt: 'asc' }
    }),
    prisma.ticket.groupBy({
      by: ["assigneeId"],
      where: {
        ...projectTickets,
        completedAt: { gte: startOfMonth },
        assigneeId: { not: null },
      },
      _count: { id: true },
    }),
    prisma.ticket.findMany({
      where: {
        ...projectTickets,
        assigneeId: { not: null },
        completedAt: { not: null },
        dueDate: { not: null },
      },
      select: { assigneeId: true, completedAt: true, dueDate: true }
    }),
  ]);

  const completedMap = new Map(completedThisMonth.map((r) => [r.assigneeId!, r._count.id]));

  // Merge multi-assignee completions (fail-soft pre-migration: table may not exist).
  // The primary assignee is also stored in the join table, so skip rows where
  // the user is already counted as primary to avoid double-counting.
  try {
    const extraCompleted = await prisma.ticketAssignee.findMany({
      where: {
        ticket: {
          ...projectTickets,
          completedAt: { gte: startOfMonth },
        },
      },
      select: { userId: true, ticket: { select: { assigneeId: true } } },
    });
    for (const row of extraCompleted) {
      if (row.ticket.assigneeId === row.userId) continue;
      completedMap.set(row.userId, (completedMap.get(row.userId) ?? 0) + 1);
    }
  } catch (error) {
    console.error("people extra-assignee merge fallback (non-blocking):", error);
  }

  const productivityMap = new Map<string, { total: number; onTime: number }>();
  for (const t of completedWithDueDates) {
    if (!t.assigneeId) continue;
    if (!productivityMap.has(t.assigneeId)) {
      productivityMap.set(t.assigneeId, { total: 0, onTime: 0 });
    }
    const stats = productivityMap.get(t.assigneeId)!;
    stats.total += 1;
    if (t.completedAt! <= t.dueDate!) {
      stats.onTime += 1;
    }
  }

  // Merge multi-assignee on-time stats (fail-soft pre-migration, skip primaries)
  try {
    const extraWithDates = await prisma.ticketAssignee.findMany({
      where: {
        ticket: {
          ...projectTickets,
          completedAt: { not: null },
          dueDate: { not: null },
        },
      },
      select: {
        userId: true,
        ticket: { select: { completedAt: true, dueDate: true, assigneeId: true } },
      },
    });
    for (const row of extraWithDates) {
      if (row.ticket.assigneeId === row.userId) continue;
      if (!productivityMap.has(row.userId)) {
        productivityMap.set(row.userId, { total: 0, onTime: 0 });
      }
      const stats = productivityMap.get(row.userId)!;
      stats.total += 1;
      if (row.ticket.completedAt! <= row.ticket.dueDate!) {
        stats.onTime += 1;
      }
    }
  } catch (error) {
    console.error("people extra-assignee productivity fallback (non-blocking):", error);
  }

  const initialUsers = users.map(user => ({
    id: user.id,
    displayName: user.displayName,
    avatarColor: user.avatarColor,
    department: user.department,
    role: user.role,
    assignedCount: user._count.ticketsAssigned,
    completedCount: completedMap.get(user.id) ?? 0,
    prodStats: productivityMap.get(user.id) || null,
    lastActivity: user.activityLogs[0]?.createdAt ?? null,
    lastSeenAt: user.lastSeenAt,
    boardIds: user.accessibleBoards.map(b => b.id)
  }));

  const isAdmin = session.user.role === "ADMIN";
  const [invites, seats] = isAdmin
    ? await Promise.all([
        prisma.invitation.findMany({
          where: { acceptedAt: null, revokedAt: null },
          orderBy: { createdAt: "desc" },
          take: 200,
          select: { id: true, email: true, role: true, expiresAt: true, invitedBy: { select: { displayName: true } } },
        }),
        getSeatUsage(),
      ])
    : [[], null];

  return (
    <PeopleClient
      initialUsers={initialUsers}
      pendingInvites={invites.map((i) => ({ id: i.id, email: i.email, role: i.role, expiresAt: i.expiresAt, invitedBy: i.invitedBy?.displayName ?? "IFlow" }))}
      seatsFree={seats?.free ?? null}
      isAdmin={isAdmin}
      currentUserId={session.user.id}
      boards={allBoards}
    />
  );
}
