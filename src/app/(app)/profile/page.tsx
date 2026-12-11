import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notFound, redirect } from "next/navigation";
import { accessibleBoardIds, ticketAccessWhere, ticketHref, viewerOf } from "@/lib/authz/boards";
import { ProfileClient } from "@/components/people/ProfileClient";
import { averageCycleDays } from "@/lib/dashboard/report";
import { AccountEmailCard } from "@/components/people/AccountEmailCard";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "My Profile — IFlow" };

export default async function MyProfilePage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const userId = session.user.id;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      displayName: true,
      department: true,
      role: true,
      avatarColor: true,
      isActive: true,
      createdAt: true,
      lastSeenAt: true,
      email: true,
      emailVerifiedAt: true,
    },
  });

  if (!user) notFound();

  // Your own history, minus tickets on boards you no longer have access to
  // (unless you're still assigned). Admins see everything.
  const visibleTickets = ticketAccessWhere(viewerOf(session.user));

  const now = new Date();
  const oneYearAgo = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);

  // Parallel data fetching
  const [
    currentOpenTickets,
    lastActivity,
    activityLogsForHeatmap,
    recentActivityRows,
    inProgressLogs,
    accessible,
  ] = await Promise.all([
    // Current open tickets by priority
    prisma.ticket.groupBy({
      by: ["priority"],
      where: {
        assigneeId: userId,
        completedAt: null,
        ...visibleTickets,
      },
      _count: { id: true },
    }),
    // Last activity
    prisma.activityLog.findFirst({
      where: { userId, ticket: visibleTickets },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
    // All activity in last year for heatmap
    prisma.activityLog.findMany({
      where: {
        userId,
        createdAt: { gte: oneYearAgo },
        ticket: visibleTickets,
      },
      select: { createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
    // Recent activity feed (first page)
    prisma.activityLog.findMany({
      where: { userId, ticket: visibleTickets },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        ticket: { select: { id: true, title: true, boardId: true } },
        user: { select: { id: true, displayName: true } },
      },
    }),
    // For avg time in progress computation
    prisma.activityLog.findMany({
      where: {
        userId,
        action: "MOVED",
        toValue: "In Progress",
        ticket: visibleTickets,
      },
      include: {
        ticket: { select: { id: true, completedAt: true } },
      },
    }),
    accessibleBoardIds(session.user.id, session.user.role),
  ]);
  // Ticket links: the board when the viewer may open it, else My Tasks.
  const recentActivity = recentActivityRows.map((log) => ({
    ...log,
    ticket: { ...log.ticket, href: ticketHref(log.ticket, accessible) },
  }));

  // Compute avg time in progress
  // From the move into In Progress to completion; moves logged after completion are left out (lib/dashboard/report).
  const inProgressDays = averageCycleDays(inProgressLogs.map((l) => ({ createdAt: l.createdAt, completedAt: l.ticket.completedAt })));
  const avgDaysInProgress: string | null = inProgressDays === null ? null : `${inProgressDays.toFixed(1)} days`;

  // Open workload totals
  const openTotal = currentOpenTickets.reduce((s, g) => s + g._count.id, 0);
  const priorityMap = Object.fromEntries(currentOpenTickets.map((g) => [g.priority, g._count.id]));

  // Heatmap data: count per day
  const heatmapData = new Map<string, number>();
  for (const log of activityLogsForHeatmap) {
    const key = log.createdAt.toISOString().split("T")[0];
    heatmapData.set(key, (heatmapData.get(key) ?? 0) + 1);
  }

  const { email, emailVerifiedAt, ...profileUser } = user;
  return (
    <ProfileClient
      accountSection={<AccountEmailCard email={email} verified={!!emailVerifiedAt} />}
      user={profileUser}
      openTotal={openTotal}
      priorityMap={priorityMap}
      avgDaysInProgress={avgDaysInProgress}
      heatmapData={Object.fromEntries(heatmapData)}
      recentActivity={recentActivity}
      lastActivity={lastActivity}
    />
  );
}
