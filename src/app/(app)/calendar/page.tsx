import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { accessibleBoardIds, boardAccessWhere, ticketAccessWhere, ticketHref, viewerOf } from "@/lib/authz/boards";
import CalendarClient from "./CalendarClient";
import { ToolClosed } from "@/components/shared/ToolClosed";
import { toolIsClosed } from "@/lib/authz/tools";

export const metadata = {
  title: "Calendar — IFlow",
  description: "Manage your team's schedule and deadlines.",
};

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ month?: string, year?: string }> }) {
  if (await toolIsClosed("calendar")) return <ToolClosed tool="calendar" />;
  const params = await searchParams;
  const today = new Date();

  // Validate + clamp query params so ?month=abc can never produce Invalid Date
  const rawMonth = params.month ? parseInt(params.month, 10) : today.getMonth() + 1;
  const rawYear = params.year ? parseInt(params.year, 10) : today.getFullYear();
  const month = Number.isNaN(rawMonth) ? today.getMonth() + 1 : Math.min(12, Math.max(1, rawMonth));
  const year = Number.isNaN(rawYear) ? today.getFullYear() : Math.min(2100, Math.max(2000, rawYear));
  
  const currentMonthDate = new Date(year, month - 1, 1);
  
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDayOfMonth = currentMonthDate.getDay();
  
  const monthName = currentMonthDate.toLocaleString('default', { month: 'long' });
  const shortMonthName = currentMonthDate.toLocaleString('default', { month: 'short' });
  
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const viewer = viewerOf(session.user);

  // This month's tickets the viewer may see (board access, or assigned to them).
  const ticketRows = await prisma.ticket.findMany({
    where: {
      ...ticketAccessWhere(viewer),
      dueDate: {
        gte: new Date(year, month - 1, 1),
        lt: new Date(year, month, 1),
      },
    },
    select: {
      id: true,
      title: true,
      dueDate: true,
      boardId: true,
    },
  });

  const accessible = await accessibleBoardIds(viewer.id, viewer.role);
  const tickets = ticketRows.map((t) => ({ ...t, href: ticketHref(t, accessible) }));

  // Boards the viewer may open, plus the boards of tickets assigned to them (so those still get a name).
  const ticketBoardIds = Array.from(new Set(tickets.map((t) => t.boardId)));
  const boards = await prisma.board.findMany({
    where: { OR: [boardAccessWhere(viewer), { id: { in: ticketBoardIds } }] },
    select: {
      id: true,
      name: true,
    },
  });

  return (
    <CalendarClient 
      boards={boards}
      tickets={tickets}
      month={month}
      year={year}
      monthName={monthName}
      shortMonthName={shortMonthName}
      firstDayOfMonth={firstDayOfMonth}
      daysInMonth={daysInMonth}
      todayDate={today.getDate()}
      todayMonth={today.getMonth() + 1}
      todayYear={today.getFullYear()}
    />
  );
}
