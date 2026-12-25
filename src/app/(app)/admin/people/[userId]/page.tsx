import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCachedSession } from "@/lib/queries";
import { cleanTools } from "@/lib/tools";
import { idSchema } from "@/lib/validators";
import { PersonClient } from "./PersonClient";

export const metadata: Metadata = { title: "Person — Admin — IFlow" };

/** Admin → one person: their details, role, tools, boards and environments in one place. */
export default async function AdminPersonPage({ params }: { params: Promise<{ userId: string }> }) {
  const [{ userId }, session] = await Promise.all([params, getCachedSession()]);
  if (!session?.user) return null;
  if (session.user.role !== "ADMIN") redirect("/overview");
  if (!idSchema.safeParse(userId).success) notFound();

  const [person, org, projects, environments] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true, displayName: true, username: true, email: true, role: true, department: true, avatarColor: true, isActive: true,
        lastSeenAt: true, toolsOn: true, toolsOff: true, accessibleBoards: { select: { id: true } },
      },
    }),
    prisma.organization.findUnique({ where: { id: session.user.orgId }, select: { toolsOff: true, memberToolsOff: true, managerToolsOff: true } }),
    prisma.project.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, boards: { orderBy: { createdAt: "asc" }, select: { id: true, name: true, key: true } } } }),
    prisma.environment.findMany({
      orderBy: [{ project: { name: "asc" } }, { name: "asc" }],
      select: {
        id: true, name: true, project: { select: { name: true } },
        allowedUsers: { where: { id: userId }, select: { id: true } },
        writeUsers: { where: { id: userId }, select: { id: true } },
      },
    }),
  ]);
  if (!person) notFound();
  const { toolsOn, toolsOff, accessibleBoards, ...details } = person;

  return (
    <PersonClient
      // A save refreshes the page: start from what is stored.
      key={`${person.id}:${person.role}`}
      person={details}
      isMe={person.id === session.user.id}
      company={{ company: cleanTools(org?.toolsOff), member: cleanTools(org?.memberToolsOff), manager: cleanTools(org?.managerToolsOff) }}
      tools={{ on: cleanTools(toolsOn), off: cleanTools(toolsOff) }}
      projects={projects.filter((p) => p.boards.length > 0)}
      boardIds={accessibleBoards.map((b) => b.id)}
      environments={environments.map((e) => ({ id: e.id, name: e.name, project: e.project.name, level: e.writeUsers.length ? "edit" : e.allowedUsers.length ? "view" : "none" }))}
    />
  );
}
