import type { Prisma } from "@prisma/client";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { TeamView } from "@/components/teams/TeamView";
import { accessibleBoardIds, ticketAccessWhere, ticketHref, viewerOf } from "@/lib/authz/boards";
import { prisma } from "@/lib/prisma";
import { getCachedSession, getCachedUsers } from "@/lib/queries";
import { teamRights } from "@/lib/teams";
import { ToolClosed } from "@/components/shared/ToolClosed";
import { toolIsClosed } from "@/lib/authz/tools";

type Props = { params: Promise<{ teamId: string }> };
const PERSON = { id: true, displayName: true, avatarColor: true } as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (await toolIsClosed("teams")) return { title: "Teams — IFlow" };
  const team = await prisma.team.findUnique({ where: { id: (await params).teamId }, select: { name: true } });
  return { title: `${team?.name ?? "Team"} — IFlow` };
}

export default async function TeamPage({ params }: Props) {
  if (await toolIsClosed("teams")) return <ToolClosed tool="teams" />;
  const [{ teamId }, session] = await Promise.all([params, getCachedSession()]);
  if (!session?.user) return null;
  const viewer = viewerOf(session.user);
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: {
      id: true, name: true, description: true, openToJoin: true, createdById: true,
      createdBy: { select: { displayName: true } },
      members: { where: { user: { isActive: true } }, orderBy: { user: { displayName: "asc" } }, select: { user: { select: { ...PERSON, department: true } } } },
    },
  });
  if (!team) notFound();
  const members = team.members.map((m) => m.user);
  const ids = members.map((m) => m.id);

  // Only issues the VIEWER may open are listed or counted, whoever they belong to.
  const openOf = (people: string[]): Prisma.TicketWhereInput => ({
    completedAt: null,
    AND: [ticketAccessWhere(viewer), { OR: [{ assigneeId: { in: people } }, { extraAssignees: { some: { userId: { in: people } } } }] }],
  });
  const open = openOf(ids);
  const [tickets, issueCount, users, accessible, counts] = await Promise.all([
    prisma.ticket.findMany({
      where: open,
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: {
        id: true, number: true, title: true, type: true, priority: true, boardId: true,
        board: { select: { key: true } },
        column: { select: { name: true } },
        assignee: { select: PERSON },
        extraAssignees: { select: { user: { select: PERSON } } },
      },
    }),
    prisma.ticket.count({ where: open }),
    getCachedUsers(),
    accessibleBoardIds(viewer.id, viewer.role),
    Promise.all(ids.map((id) => prisma.ticket.count({ where: openOf([id]) }))),
  ]);

  return (
    <TeamView
      team={{ id: team.id, name: team.name, description: team.description, openToJoin: team.openToJoin, createdBy: team.createdBy?.displayName ?? null }}
      members={members.map((m, i) => ({ ...m, open: counts[i] ?? 0 }))}
      others={users.filter((u) => !ids.includes(u.id)).map((u) => ({ id: u.id, displayName: u.displayName, avatarColor: u.avatarColor }))}
      issues={tickets.map((t) => {
        const people = new Map([t.assignee, ...t.extraAssignees.map((e) => e.user)].filter((p) => p !== null).map((p) => [p.id, p]));
        return { id: t.id, key: `${t.board.key}-${t.number}`, title: t.title, type: t.type, priority: t.priority, status: t.column.name, href: ticketHref(t, accessible), people: [...people.values()].filter((p) => ids.includes(p.id)).slice(0, 4) };
      })}
      issueCount={issueCount}
      rights={teamRights(session.user, { createdById: team.createdById, openToJoin: team.openToJoin, isMember: ids.includes(session.user.id) })}
      meId={session.user.id}
    />
  );
}
