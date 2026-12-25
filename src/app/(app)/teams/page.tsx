import type { Metadata } from "next";
import { TeamsHome } from "@/components/teams/TeamsHome";
import { prisma } from "@/lib/prisma";
import { getCachedSession, getCachedUsers } from "@/lib/queries";
import { teamRights } from "@/lib/teams";
import { ToolClosed } from "@/components/shared/ToolClosed";
import { toolIsClosed } from "@/lib/authz/tools";

export const metadata: Metadata = { title: "Teams — IFlow" };

export default async function TeamsPage() {
  if (await toolIsClosed("teams")) return <ToolClosed tool="teams" />;
  const session = await getCachedSession();
  if (!session?.user) return null;
  const me = session.user;
  const [teams, users] = await Promise.all([
    prisma.team.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true, name: true, description: true, openToJoin: true, createdById: true,
        members: { where: { user: { isActive: true } }, orderBy: { joinedAt: "asc" }, select: { user: { select: { id: true, displayName: true, avatarColor: true } } } },
      },
    }),
    getCachedUsers(),
  ]);
  return (
    <TeamsHome
      teams={teams.map((t) => {
        const people = t.members.map((m) => m.user);
        const mine = people.some((p) => p.id === me.id);
        return { id: t.id, name: t.name, description: t.description, people, mine, canJoin: teamRights(me, { createdById: t.createdById, openToJoin: t.openToJoin, isMember: mine }).join };
      })}
      people={users.filter((u) => u.id !== me.id).map((u) => ({ id: u.id, displayName: u.displayName, avatarColor: u.avatarColor }))}
    />
  );
}
