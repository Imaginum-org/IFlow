"use server";

/** Admin → Tools and access: which tools the company, each role and each person has (rules: src/lib/tools.ts). */
import { z } from "zod";
import { auth, invalidateOrgProfiles, invalidateProfile } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { assertCanManageUser, StaffTargetError } from "@/lib/authz/staff";
import { log, logId } from "@/lib/log";
import { prisma } from "@/lib/prisma";
import { cleanTools, TOOL_KEYS, type CompanyTools, type PersonTools, type ToolKey } from "@/lib/tools";

type Result<T> = { success: true; data: T } | { success: false; error: string };

const toolList = z.array(z.enum(TOOL_KEYS)).max(TOOL_KEYS.length * 2);
const companySchema = z.object({ company: toolList, member: toolList, manager: toolList });
const personSchema = z.object({ userId: z.string().cuid(), on: toolList, off: toolList });

/** What was turned off and on between two "off" lists, for the audit log. */
const diff = (before: readonly ToolKey[], after: readonly ToolKey[]) => ({ off: after.filter((k) => !before.includes(k)), on: before.filter((k) => !after.includes(k)) });

/** The lists are what is OFF. People see the change on their next page, within half a minute. */
export async function saveCompanyTools(input: CompanyTools): Promise<Result<CompanyTools>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    if (session.user.role !== "ADMIN") return { success: false, error: "Only workspace admins can choose tools" };
    const parsed = companySchema.safeParse(input);
    if (!parsed.success) return { success: false, error: "Something in that list isn't a tool. Reload the page and try again." };
    const next: CompanyTools = { company: cleanTools(parsed.data.company), member: cleanTools(parsed.data.member), manager: cleanTools(parsed.data.manager) };

    const orgId = session.user.orgId;
    const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { toolsOff: true, memberToolsOff: true, managerToolsOff: true } });
    if (!org) return { success: false, error: "Workspace not found" };
    await prisma.organization.update({ where: { id: orgId }, data: { toolsOff: next.company, memberToolsOff: next.member, managerToolsOff: next.manager } });
    invalidateOrgProfiles(orgId);

    const changes = {
      company: diff(cleanTools(org.toolsOff), next.company),
      member: diff(cleanTools(org.memberToolsOff), next.member),
      manager: diff(cleanTools(org.managerToolsOff), next.manager),
    };
    if (Object.values(changes).some((c) => c.off.length || c.on.length)) {
      await audit({ actorId: session.user.id, action: "workspace.tools_changed", targetType: "Organization", targetId: orgId, meta: changes });
    }
    return { success: true, data: next };
  } catch (error) {
    log.error("tools.company_save_failed", { error });
    return { success: false, error: "Couldn't save the tools. Please try again." };
  }
}

/** One person's exceptions to their role. A tool in neither list follows the role. */
export async function savePersonTools(input: { userId: string } & PersonTools): Promise<Result<PersonTools>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    if (session.user.role !== "ADMIN") return { success: false, error: "Only workspace admins can choose tools" };
    const parsed = personSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: "Something in that list isn't a tool. Reload the page and try again." };
    const { userId } = parsed.data;
    const off = cleanTools(parsed.data.off);
    const on = cleanTools(parsed.data.on).filter((k) => !off.includes(k));

    if (!(await assertCanManageUser(session.user.id, userId))) return { success: false, error: "User not found" };
    const before = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, toolsOn: true, toolsOff: true } });
    if (!before) return { success: false, error: "User not found" };
    if (before.role === "ADMIN") return { success: false, error: "Admins always have every tool. Change their role first." };
    await prisma.user.update({ where: { id: userId }, data: { toolsOn: on, toolsOff: off } });
    invalidateProfile(userId);

    const hadOn = cleanTools(before.toolsOn);
    const hadOff = cleanTools(before.toolsOff);
    const meta = {
      on: on.filter((k) => !hadOn.includes(k)),
      off: off.filter((k) => !hadOff.includes(k)),
      role: [...hadOn, ...hadOff].filter((k) => !on.includes(k) && !off.includes(k)),
    };
    if (meta.on.length || meta.off.length || meta.role.length) {
      await audit({ actorId: session.user.id, action: "member.tools_changed", targetType: "User", targetId: userId, meta });
    }
    return { success: true, data: { on, off } };
  } catch (error) {
    if (error instanceof StaffTargetError) return { success: false, error: error.message };
    log.error("tools.person_save_failed", { error, targetUserId: logId(input?.userId) });
    return { success: false, error: "Couldn't save their tools. Please try again." };
  }
}
