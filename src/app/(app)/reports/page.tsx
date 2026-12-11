import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ReportsClientLoader } from "./ReportsClientLoader";
import { getActiveProject } from "@/lib/project";
import { ticketAccessWhere, viewerOf } from "@/lib/authz/boards";
import { companyTimeZone, MAX_SERIES_ROWS, warnIfCapped } from "@/lib/dashboard/queries";
import { averageCycleDays, buildReport } from "@/lib/dashboard/report";
import { bucketDays, dayStartUtc, lastNDays } from "@/lib/dashboard/series";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Reports - IFlow" };

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ range?: string }>;
}) {
  const session = await auth();
  if (!session?.user) return null;

  const activeProject = await getActiveProject();
  if (!activeProject) return <div>No active project</div>;

  const params = await searchParams;
  const range = params.range === "week" ? "week" : "30d";

  // Company calendar days (BE-30): "week" = 7 daily buckets, "30d" = 4 weekly buckets.
  const timeZone = await companyTimeZone();
  const now = new Date();
  const days = lastNDays(now, timeZone, range === "week" ? 7 : 28);
  const buckets = bucketDays(days, range === "week" ? 1 : 7);
  const startDate = dayStartUtc(days[0], timeZone);
  const intervalLabel = range === "week" ? "Day" : "Week";

  // This project's tickets, limited to the ones the viewer may see (board access, or assigned to them).
  const baseFilter = {
    AND: [{ board: { projectId: activeProject.id } }, ticketAccessWhere(viewerOf(session.user))],
  };

  const users = await prisma.user.findMany({
    // The admin account is never assigned work — keep it out of velocity/workload
    where: { isActive: true, role: { not: "ADMIN" } },
    select: { id: true, displayName: true, avatarColor: true },
    orderBy: { displayName: "asc" },
  });

  const [createdCount, overdueTickets, completedTickets, activeTickets, expenses] = await Promise.all([
    prisma.ticket.count({
      where: { ...baseFilter, createdAt: { gte: startDate } },
    }),
    prisma.ticket.findMany({
      where: {
        ...baseFilter,
        dueDate: { lt: now },
        completedAt: null,
      },
      include: {
        assignee: { select: { id: true, displayName: true, avatarColor: true } },
      },
      orderBy: { dueDate: "asc" },
      take: 50,
    }),
    // Everything completed in the range (timestamps and assignee only).
    prisma.ticket.findMany({
      where: { ...baseFilter, completedAt: { gte: startDate } },
      select: { createdAt: true, completedAt: true, dueDate: true, assigneeId: true },
      take: MAX_SERIES_ROWS,
    }),
    // Open, assigned work for the workload view
    prisma.ticket.findMany({
      where: { ...baseFilter, completedAt: null, assigneeId: { not: null } },
      select: { assigneeId: true },
    }),
    // Expenses for Budget Burn Rate
    prisma.expense.findMany({
      where: { date: { gte: startDate } },
      select: { amount: true, date: true },
      orderBy: { date: "asc" },
    }),
  ]);

  warnIfCapped("reports", completedTickets.length);
  const report = buildReport({
    buckets,
    timeZone,
    intervalLabel,
    users,
    completed: completedTickets,
    open: activeTickets,
  });

  // The client gets the summary only (allPeople/allWorkload are server-side helpers).
  const { allPeople: _allPeople, allWorkload: _allWorkload, ...reportForClient } = report;

  // Average cycle time over everything completed in the range
  const avgDays = averageCycleDays(completedTickets);
  const avgCycleTime = avgDays === null ? "—" : `${avgDays.toFixed(1)}d`;

  // Budget burn (cumulative spend per bucket, company days)
  const bucketStarts = buckets.map((b) => dayStartUtc(b.key, timeZone).getTime());
  let cumulative = 0;
  const budgetData = buckets.map((b, i) => {
    const from = bucketStarts[i];
    const to = i + 1 < buckets.length ? bucketStarts[i + 1] : Number.POSITIVE_INFINITY;
    cumulative += expenses.filter((e) => e.date.getTime() >= from && e.date.getTime() < to).reduce((s, e) => s + e.amount, 0);
    return { name: report.buckets[i].label, spend: cumulative };
  });

  return (
    <ReportsClientLoader
      stats={{ createdCount, completedInRange: completedTickets.length, overdueCount: overdueTickets.length, avgCycleTime }}
      overdueTickets={overdueTickets}
      report={reportForClient}
      budgetData={budgetData}
      users={users}
      currentRange={range}
    />
  );
}
