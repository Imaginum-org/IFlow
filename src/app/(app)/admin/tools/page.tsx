import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCachedSession } from "@/lib/queries";
import { cleanTools } from "@/lib/tools";
import { AdminHeader } from "../AdminHeader";
import { ToolsClient } from "./ToolsClient";

export const metadata: Metadata = { title: "Tools and access — IFlow" };

/** Admin → Tools and access: which tools the company and each role has, and who has exceptions. */
export default async function AdminToolsPage() {
  const session = await getCachedSession();
  if (!session?.user) return null;
  if (session.user.role !== "ADMIN") redirect("/overview");
  const [org, people] = await Promise.all([
    prisma.organization.findUnique({ where: { id: session.user.orgId }, select: { toolsOff: true, memberToolsOff: true, managerToolsOff: true } }),
    prisma.user.findMany({
      where: { isActive: true, role: { not: "ADMIN" } },
      select: { id: true, displayName: true, avatarColor: true, role: true, toolsOn: true, toolsOff: true },
      orderBy: { displayName: "asc" },
    }),
  ]);
  return (
    <div className="w-full px-4 sm:px-6 lg:px-10 py-6 max-w-6xl mx-auto space-y-5 animate-fade-in">
      <AdminHeader active="tools" />
      <ToolsClient
        initial={{ company: cleanTools(org?.toolsOff), member: cleanTools(org?.memberToolsOff), manager: cleanTools(org?.managerToolsOff) }}
        people={people.map(({ toolsOn, toolsOff, ...p }) => ({ ...p, on: cleanTools(toolsOn), off: cleanTools(toolsOff) }))}
      />
    </div>
  );
}
