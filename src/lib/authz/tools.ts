/**
 * The server's checks for Tools and access (rules: src/lib/tools.ts). Every page and action of a
 * tool calls one of these; hiding a menu entry is never the only protection.
 */
import { prisma } from "@/lib/prisma";
import { getCachedSession } from "@/lib/queries";
import { cleanTools, closedTools, hasTool, toolOffMessage, type ToolKey } from "@/lib/tools";

export { hasTool, toolOffMessage } from "@/lib/tools";

/** For pages: true when the signed-in person may not open this tool. */
export async function toolIsClosed(tool: ToolKey): Promise<boolean> {
  const session = await getCachedSession();
  return !!session?.user && !hasTool(session.user, tool);
}

/** For actions that return `{ success, error }`: the refusal, or null when the person has the tool. */
export function toolRefusal(user: Parameters<typeof hasTool>[0], tool: ToolKey): { success: false; error: string } | null {
  return hasTool(user, tool) ? null : { success: false, error: toolOffMessage(tool) };
}

/** Of these people, the ones who don't have the tool (e.g. nobody can write to someone without Chat). */
export async function peopleWithoutTool(tool: ToolKey, userIds: readonly string[]): Promise<{ id: string; displayName: string }[]> {
  if (userIds.length === 0) return [];
  const [org, people] = await Promise.all([
    prisma.organization.findFirst({ select: { toolsOff: true, memberToolsOff: true, managerToolsOff: true } }),
    prisma.user.findMany({ where: { id: { in: [...userIds] } }, select: { id: true, displayName: true, role: true, toolsOn: true, toolsOff: true } }),
  ]);
  const company = { company: cleanTools(org?.toolsOff), member: cleanTools(org?.memberToolsOff), manager: cleanTools(org?.managerToolsOff) };
  return people
    .filter((p) => closedTools(p.role, company, { on: cleanTools(p.toolsOn), off: cleanTools(p.toolsOff) }).includes(tool))
    .map(({ id, displayName }) => ({ id, displayName }));
}
