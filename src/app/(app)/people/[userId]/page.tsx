import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";
import { accessibleBoardIds, ticketAccessWhere, ticketHref, viewerOf } from "@/lib/authz/boards";
import { ProfileClient } from "@/components/people/ProfileClient";
import { averageCycleDays } from "@/lib/dashboard/report";
import type { Metadata } from "next";
import { ToolClosed } from "@/components/shared/ToolClosed";
import { toolIsClosed } from "@/lib/authz/tools";

interface PersonPageProps {
  params: Promise<{ userId: string }>;
}

export async function generateMetadata(props: PersonPageProps): Promise<Metadata> {
  if (await toolIsClosed("people")) return { title: "People — IFlow" };
  const { userId } = await props.params;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { displayName: true } });
  return { title: user ? `${user.displayName} — IFlow` : "Person — IFlow" };
}

export default async function PersonPage(props: PersonPageProps) {
  if (await toolIsClosed("people")) return <ToolClosed tool="people" />;
  const { userId } = await props.params;
  const session = await auth();
  if (!session?.user) return null;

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
    },
  });

  if (!user) notFound();

  // Only tickets (and their activity) the VIEWER may see are counted or listed;
  // Admins see everything (ticketAccessWhere returns {} for them).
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

  return (
    <ProfileClient
      user={user}
      openTotal={openTotal}
      priorityMap={priorityMap}
      avgDaysInProgress={avgDaysInProgress}
      heatmapData={Object.fromEntries(heatmapData)}
      recentActivity={recentActivity}
      lastActivity={lastActivity}
    />
  );
}
