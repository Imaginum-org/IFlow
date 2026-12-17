import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getCachedBoardMeta, getCachedLabels, getCachedSession, getCachedUsers } from "@/lib/queries";
import { prisma } from "@/lib/prisma";
import { companyTimeZone } from "@/lib/dashboard/queries";
import { monthKey, parseMonth, ymdIn } from "@/lib/board/calendar";
import { BoardViewHeader } from "@/components/board/BoardViewHeader";
import { BoardCalendar } from "@/components/board/BoardCalendar";

type Props = { params: Promise<{ boardId: string }>; searchParams: Promise<{ month?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { boardId } = await params;
  const board = await getCachedBoardMeta(boardId);
  return { title: board ? `${board.name} calendar — IFlow` : "Calendar — IFlow" };
}

/** A board's Calendar tab (as in Jira): its issues on their due dates, a month at a time. */
export default async function BoardCalendarPage({ params, searchParams }: Props) {
  const [{ boardId }, sp, session] = await Promise.all([params, searchParams, getCachedSession()]);
  if (!session?.user) return null;
  const board = await getCachedBoardMeta(boardId);
  if (!board) notFound();

  const timeZone = await companyTimeZone();
  const today = ymdIn(new Date(), timeZone);
  const chosen = parseMonth(sp.month) ?? { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
  // A little wider than the month (whole weeks, any time zone); the page places each issue on its day.
  const from = new Date(Date.UTC(chosen.year, chosen.month - 1, 1) - 8 * 86_400_000);
  const to = new Date(Date.UTC(chosen.year, chosen.month, 1) + 8 * 86_400_000);

  const [tickets, unscheduled, users, labels] = await Promise.all([
    prisma.ticket.findMany({
      where: { boardId: board.id, dueDate: { gte: from, lt: to } },
      orderBy: [{ dueDate: "asc" }, { number: "asc" }],
      take: 1000,
      select: {
        id: true,
        number: true,
        title: true,
        type: true,
        priority: true,
        dueDate: true,
        columnId: true,
        assignee: { select: { id: true, displayName: true, avatarColor: true } },
      },
    }),
    prisma.ticket.count({ where: { boardId: board.id, dueDate: null, column: { category: { not: "DONE" } } } }),
    getCachedUsers(),
    getCachedLabels(),
  ]);

  return (
    <div className="flex flex-col h-full overflow-hidden flex-1">
      <BoardViewHeader board={board} />
      <BoardCalendar
        board={{ id: board.id, key: board.key }}
        month={monthKey(chosen.year, chosen.month)}
        columns={board.columns}
        tickets={tickets.map((t) => ({ ...t, dueDate: t.dueDate!.toISOString() }))}
        unscheduled={unscheduled}
        users={users}
        labels={labels}
        boardMemberIds={board.members.map((m) => m.id)}
        currentUserId={session.user.id}
        currentUserRole={session.user.role}
      />
    </div>
  );
}
