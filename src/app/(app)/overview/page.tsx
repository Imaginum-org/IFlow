import { getCachedSession, getCachedUsers } from "@/lib/queries";
import { prisma } from "@/lib/prisma";
import { accessibleBoardIds, boardAccessWhere, ticketAccessWhere, ticketHref, viewerOf } from "@/lib/authz/boards";
import { companyTimeZone, dailyCreatedCompleted } from "@/lib/dashboard/queries";
import { countByDay, dayStartUtc, lastNDays } from "@/lib/dashboard/series";
import { OverviewDashboardLoader } from "./OverviewDashboardLoader";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Overview - IFlow" };

export default async function OverviewPage(props: { searchParams: Promise<{ range?: string, projectId?: string }> }) {
  const searchParams = await props.searchParams;
  const rangeMap: Record<string, number> = { "7d": 7, "30d": 30, "90d": 90 };
  const range = rangeMap[searchParams.range || "7d"] || 7;
  const projectId = searchParams.projectId;
  
  const session = await getCachedSession();
  if (!session?.user) return null;

  // Board access (lib/authz): boards the viewer may open, and tickets on them
  // or assigned to the viewer. Admins see everything (both helpers return {}).
  const viewer = viewerOf(session.user);
  const boardScope = { ...boardAccessWhere(viewer), ...(projectId ? { projectId } : {}) };
  const ticketScope = { AND: [projectId ? { board: { projectId } } : {}, ticketAccessWhere(viewer)] };

  // Days are the company's calendar days (BE-30); "completed" means Ticket.completedAt.
  const timeZone = await companyTimeZone();
  const now = new Date();
  const rangeDays = lastNDays(now, timeZone, range);
  const rangeStart = dayStartUtc(rangeDays[0], timeZone);

  function startOfToday() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }

  // We optimize this with Promise.all and concurrent queries, just as before.
  // Project cards use grouped counts (no per-ticket rows), so the page stays
  // fast as ticket volume grows over time.
  const [
    projectRows,
    ticketCounts,
    boardRows,
    columnRows,
    statusGroups,
    activityLogs,
    topActiveRaw,
    upcomingDeadlineRows,
    allUsers,
    myFocusRows,
    accessible,
  ] = await Promise.all([
    prisma.project.findMany({
      where: projectId ? { id: projectId } : {},
      select: { id: true, name: true, createdAt: true },
    }),
    prisma.ticket.groupBy({
      by: ["boardId", "columnId"],
      where: { board: boardScope },
      _count: { id: true },
    }),
    prisma.board.findMany({
      where: boardScope,
      select: { id: true, projectId: true },
    }),
    prisma.column.findMany({
      where: { board: boardScope },
      select: { id: true, name: true, order: true, category: true },
    }),
    prisma.ticket.groupBy({
      by: ["columnId"],
      where: ticketScope,
      _count: { id: true },
    }),
    prisma.activityLog.findMany({
      where: { ticket: ticketScope },
      include: {
        user: { select: { id: true, displayName: true, avatarColor: true } },
        ticket: { select: { id: true, title: true, board: { select: { name: true } } } }
      },
      orderBy: { createdAt: "desc" },
      take: 20
    }),
    // Top-3 most active users in range (single grouped query, not full rows)
    prisma.activityLog.groupBy({
      by: ["userId"],
      where: {
        // People only: GitHub's changes (userId null) don't make it a top contributor.
        userId: { not: null },
        createdAt: { gte: rangeStart },
        ticket: ticketScope,
      },
      _count: { id: true },
      orderBy: { _count: { id: "desc" } },
      take: 3,
    }),
    prisma.ticket.findMany({
      where: {
        ...ticketScope,
        dueDate: { gte: startOfToday() },
        column: { category: { not: "DONE" } },
      },
      select: {
        id: true,
        title: true,
        dueDate: true,
        boardId: true,
        board: { select: { name: true, project: { select: { name: true } } } },
        assignee: { select: { id: true, displayName: true, avatarColor: true } }
      },
      orderBy: { dueDate: "asc" },
      take: 6
    }),
    getCachedUsers(),
    // The viewer's own open work, soonest due first — the "Your focus" list.
    prisma.ticket.findMany({
      where: {
        ...ticketScope,
        OR: [
          { assigneeId: session.user.id },
          { extraAssignees: { some: { userId: session.user.id } } },
        ],
        column: { category: { not: "DONE" } },
      },
      select: {
        id: true,
        title: true,
        dueDate: true,
        priority: true,
        boardId: true,
        board: { select: { name: true } },
        column: { select: { name: true, category: true } },
      },
      orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { updatedAt: "desc" }],
      take: 6,
    }).catch((e) => {
      console.error("myFocus query failed (non-blocking):", e);
      return [];
    }),
    accessibleBoardIds(viewer.id, viewer.role),
  ]);
  // Ticket links: the board when the viewer may open it, else My Tasks.
  const upcomingDeadlines = upcomingDeadlineRows.map((t) => ({ ...t, href: ticketHref(t, accessible) }));
  const myFocus = myFocusRows.map((t) => ({ ...t, href: ticketHref(t, accessible) }));

  const allColumnIds = statusGroups.map(g => g.columnId);
  const columnDetails = await prisma.column.findMany({
    where: { id: { in: allColumnIds } },
    select: { id: true, name: true, order: true, category: true },
  });
  const columnMap = new Map(columnDetails.map(c => [c.id, c]));

  // Buckets come from each column's category, so renamed columns still count correctly.
  type Cat = (typeof columnDetails)[number]["category"];
  const isOpen = (c?: Cat) => c === "BACKLOG" || c === "TODO";
  const isActive = (c?: Cat) => c === "IN_PROGRESS" || c === "IN_REVIEW";
  const isDone = (c?: Cat) => c === "DONE";
  const sumWhere = (pred: (c?: Cat) => boolean) =>
    statusGroups.filter(g => pred(columnMap.get(g.columnId)?.category)).reduce((sum, g) => sum + g._count.id, 0);

  const openTasksCount = sumWhere(isOpen);
  const inProgressCount = sumWhere(isActive);
  const completedCount = sumWhere(isDone);

  const boardProject = new Map(boardRows.map(b => [b.id, b.projectId]));
  // Resolve the top-3 active user ids to display info (Admins included: they can be given work too)
  const topActive = topActiveRaw
    .map((r) => {
      const u = allUsers.find((x) => x.id === r.userId);
      if (!u) return null;
      return {
        id: u.id,
        displayName: u.displayName,
        avatarColor: u.avatarColor,
        count: r._count.id,
      };
    })
    .filter((x): x is { id: string; displayName: string; avatarColor: string; count: number } => x !== null)
    .slice(0, 3);
  const columnCategory = new Map(columnRows.map(c => [c.id, c.category]));
  const boardsPerProject = new Map<string, number>();
  boardRows.forEach(b => boardsPerProject.set(b.projectId, (boardsPerProject.get(b.projectId) ?? 0) + 1));

  const projectsFormatted = projectRows.map(p => {
    let totalTasks = 0;
    let completedTasks = 0;
    let openTasks = 0;

    ticketCounts.forEach(tc => {
      if (boardProject.get(tc.boardId) !== p.id) return;
      totalTasks += tc._count.id;
      if (isDone(columnCategory.get(tc.columnId))) {
        completedTasks += tc._count.id;
      } else {
        openTasks += tc._count.id;
      }
    });

    const progress = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);
    let status: 'On Track' | 'At Risk' | 'Behind' = 'On Track';
    if (progress < 30 && openTasks > 10) status = 'Behind';
    else if (progress < 60 && openTasks > 5) status = 'At Risk';

    return {
      id: p.id,
      name: p.name,
      boardsCount: boardsPerProject.get(p.id) ?? 0,
      openTasks,
      progress,
      status
    };
  });

  const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000);
  const onlineUsers = allUsers.filter(u => u.lastSeenAt && new Date(u.lastSeenAt) > fiveMinsAgo);

  // Sparklines: the last 7 company days. Created by createdAt, done by
  // completedAt; "in progress" = currently in an active column and last
  // changed that day (there is no per-day history for it).
  const sparkDays = lastNDays(now, timeZone, 7);
  const sparkStart = dayStartUtc(sparkDays[0], timeZone);
  const [dailySeries, sparkCreatedDone, activeTouched, recentOpen, recentInProgress, recentCompleted] = await Promise.all([
    dailyCreatedCompleted(ticketScope, rangeDays, timeZone),
    dailyCreatedCompleted(ticketScope, sparkDays, timeZone),
    prisma.ticket.findMany({
      where: { ...ticketScope, updatedAt: { gte: sparkStart }, column: { category: { in: ["IN_PROGRESS", "IN_REVIEW"] } } },
      select: { updatedAt: true },
    }),
    prisma.ticket.count({ where: { ...ticketScope, createdAt: { gte: rangeStart }, column: { category: { in: ["BACKLOG", "TODO"] } } } }),
    prisma.ticket.count({ where: { ...ticketScope, updatedAt: { gte: rangeStart }, column: { category: { in: ["IN_PROGRESS", "IN_REVIEW"] } } } }),
    prisma.ticket.count({ where: { ...ticketScope, completedAt: { gte: rangeStart } } }),
  ]);
  const sparkInProg = countByDay(activeTouched.map((t) => t.updatedAt), sparkDays, timeZone);
  const sparklineData = sparkCreatedDone.map((d, i) => ({ created: d.created, inProg: sparkInProg[i], done: d.completed }));

  const calcTrend = (recent: number, total: number) => {
    const prev = total - recent;
    return prev > 0 ? (recent / prev) * 100 : (recent > 0 ? 100 : 0);
  };

  const recentProjects = projectRows.filter(p => p.createdAt >= rangeStart).length;


  const topStats = {
    totalProjects: projectRows.length,
    openTasks: openTasksCount,
    inProgress: inProgressCount,
    completed: completedCount,
    sparklines: sparklineData,
    trends: {
      projects: calcTrend(recentProjects, projectRows.length),
      open: calcTrend(recentOpen, openTasksCount),
      inProgress: calcTrend(recentInProgress, inProgressCount),
      completed: calcTrend(recentCompleted, completedCount),
    }
  };

  const recentUsers = allUsers.filter(u => new Date(u.createdAt) >= rangeStart).length;
  const userTrend = calcTrend(recentUsers, allUsers.length);

  // Calculate workload balance
  const openAssignedTickets = await prisma.ticket.findMany({
    where: {
       ...ticketScope,
       column: { category: { not: "DONE" } },
       assigneeId: { not: null }
    },
    select: { assigneeId: true }
  });

  const workloadCounts: Record<string, number> = {};
  openAssignedTickets.forEach(t => {
    if (t.assigneeId) {
      workloadCounts[t.assigneeId] = (workloadCounts[t.assigneeId] || 0) + 1;
    }
  });

  const workloads = Object.values(workloadCounts);
  let balanceScore = 100;
  let balanceText = "Good balance across the team";
  if (workloads.length > 0) {
    const max = Math.max(...workloads);
    const min = Math.min(...workloads);
    const avg = workloads.reduce((a, b) => a + b, 0) / workloads.length;
    
    if (max - min > 5 && max > avg * 1.5) {
      balanceScore = Math.max(0, 100 - (max - min) * 5);
      balanceText = "Uneven workload distribution";
    } else if (max - min > 2) {
      balanceScore = Math.max(50, 100 - (max - min) * 3);
      balanceText = "Moderate balance across the team";
    } else {
      balanceScore = 95;
    }
  } else {
    balanceScore = 100;
    balanceText = "No assigned tasks right now";
  }

  // Per-person open load, heaviest first — concrete, unlike a single balance score.
  const userById = new Map(allUsers.map((u) => [u.id, u]));
  const workload = Object.entries(workloadCounts)
    .map(([id, open]) => {
      const u = userById.get(id);
      return u ? { id, displayName: u.displayName, avatarColor: u.avatarColor, open } : null;
    })
    .filter((w): w is { id: string; displayName: string; avatarColor: string; open: number } => w !== null)
    .sort((a, b) => b.open - a.open);

  const teamStats = {
    total: allUsers.length,
    online: onlineUsers,
    all: allUsers,
    trend: userTrend,
    balanceScore,
    balanceText,
    workload,
  };

  return (
    <div className="w-full h-full text-foreground">
      {/* We pass all the computed data down to the Client Component which will handle interactivity */}
      <OverviewDashboardLoader 
        stats={topStats}
        projects={projectsFormatted}
        activityLogs={activityLogs}
        topActive={topActive}
        dailySeries={dailySeries}
        timeZone={timeZone}
        upcomingDeadlines={upcomingDeadlines}
        teamStats={teamStats}
        range={range}
        projectId={projectId}
        viewerName={session.user.displayName}
        myFocus={myFocus}
      />
    </div>
  );
}
