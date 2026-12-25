/**
 * Tools and access (Admin → Tools and access): which parts of IFlow each person can open.
 *
 * An admin turns a tool off for the whole company, for a role, or for one person. Off means closed:
 * it is gone from the menus and search, its address says "you don't have access", and the server refuses its
 * actions (src/lib/authz/tools.ts). Overview, My Tasks, a person's boards and their profile are not
 * tools: everyone keeps them. Admins always have every tool.
 *
 * Only what is OFF is stored, so a tool added later starts on for everyone.
 *
 * Pure: no database, safe in the browser.
 */
import type { Role } from "@prisma/client";

export const TOOLS = [
  { key: "issues", label: "All issues", path: "/issues", about: "One list of every issue the person can open" },
  { key: "chat", label: "Chat", path: "/chat", about: "Channels and direct messages" },
  { key: "tracker", label: "Page Tracker", path: "/page-tracker", about: "Design, development and testing of each page" },
  { key: "docs", label: "Docs", path: "/docs", about: "Pages, files and links, and the Docs tab on boards" },
  { key: "calendar", label: "Calendar", path: "/calendar", about: "Due dates by month, across boards" },
  { key: "meetings", label: "Meetings", path: "/meetings", about: "Google Meet calls" },
  { key: "people", label: "People", path: "/people", about: "The list of people and their activity" },
  { key: "teams", label: "Teams", path: "/teams", about: "Groups of people who work together" },
  { key: "reports", label: "Reports", path: "/reports", about: "Throughput and workload charts" },
  { key: "expenses", label: "Project Expenses", path: "/expenses", about: "Shared spending and who owes what" },
  { key: "github", label: "GitHub Tracker", path: "/github", about: "Repository activity and commits" },
  { key: "environments", label: "Environments", path: "/environments", about: "Environment variables and secrets" },
] as const;

export type ToolKey = (typeof TOOLS)[number]["key"];
export const TOOL_KEYS = TOOLS.map((t) => t.key) as [ToolKey, ...ToolKey[]];
const KNOWN = new Set<string>(TOOL_KEYS);

export const toolLabel = (key: ToolKey): string => TOOLS.find((t) => t.key === key)!.label;

/** Stored lists as known tools, in the order above, without repeats. Null and unknown keys are ignored. */
export function cleanTools(list: readonly string[] | null | undefined): ToolKey[] {
  const has = new Set(list ?? []);
  return TOOL_KEYS.filter((k) => has.has(k));
}

/** What an admin set for the company. */
export type CompanyTools = { company: ToolKey[]; member: ToolKey[]; manager: ToolKey[] };
/** What an admin set for one person, on top of their role. */
export type PersonTools = { on: ToolKey[]; off: ToolKey[] };
/** For one person: follow the role, or an exception. */
export type ToolChoice = "role" | "on" | "off";

/** Is the tool on for this role, before any exception for a person? */
export function onForRole(tool: ToolKey, role: Role, c: CompanyTools): boolean {
  if (role === "ADMIN") return true;
  return !c.company.includes(tool) && !(role === "MANAGER" ? c.manager : c.member).includes(tool);
}

/** The tools closed to this person. The company's "off" beats an exception; an exception beats the role. */
export function closedTools(role: Role, c: CompanyTools, p: PersonTools): ToolKey[] {
  if (role === "ADMIN") return [];
  return TOOL_KEYS.filter((k) => {
    if (c.company.includes(k) || p.off.includes(k)) return true;
    return !p.on.includes(k) && !onForRole(k, role, c);
  });
}

export const choiceOf = (tool: ToolKey, p: PersonTools): ToolChoice => (p.off.includes(tool) ? "off" : p.on.includes(tool) ? "on" : "role");

/** Whether someone has a tool. `toolsOff` is worked out at sign-in and refreshed with the session (src/lib/auth.ts). */
export function hasTool(user: { role: Role; toolsOff?: readonly string[] | null }, tool: ToolKey): boolean {
  return user.role === "ADMIN" || !(user.toolsOff ?? []).includes(tool);
}

/** The tool an in-app address belongs to ("/docs/abc?x=1" → docs), or null when it is always open. */
export function toolOfPath(path: string | null | undefined): ToolKey | null {
  if (!path) return null;
  return TOOLS.find((t) => path === t.path || path.startsWith(`${t.path}/`) || path.startsWith(`${t.path}?`))?.key ?? null;
}

export const toolOffMessage = (tool: ToolKey): string => `You don't have access to ${toolLabel(tool)}. An admin of your workspace can turn it on for you.`;
