"use server";

import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { log } from "@/lib/log";
import type { AccessDefaults } from "@/lib/authz/default-access";

type Result<T> = { success: true; data: T } | { success: false; error: string };

const accessSchema = z.object({
  member: z.enum(["ALL", "DEPARTMENT", "NONE"]),
  manager: z.enum(["ALL", "DEPARTMENT", "NONE"]),
});

/**
 * Default board access (Admins): which boards new Members and Managers can open when they join,
 * and who a new board opens to when its creator picks nobody. People already in the workspace
 * keep the boards they have.
 */
export async function updateDefaultBoardAccess(input: AccessDefaults): Promise<Result<AccessDefaults>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    if (session.user.role !== "ADMIN") return { success: false, error: "Only workspace admins can change default board access" };
    const parsed = accessSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: "Pick an option for each role" };
    const { member, manager } = parsed.data;

    const before = await prisma.organization.findUnique({ where: { id: session.user.orgId }, select: { memberBoardAccess: true, managerBoardAccess: true } });
    if (!before) return { success: false, error: "Workspace not found" };
    await prisma.organization.update({ where: { id: session.user.orgId }, data: { memberBoardAccess: member, managerBoardAccess: manager } });
    if (before.memberBoardAccess !== member || before.managerBoardAccess !== manager) {
      await audit({
        actorId: session.user.id,
        action: "workspace.default_access_changed",
        targetType: "Organization",
        targetId: session.user.orgId,
        meta: { memberFrom: before.memberBoardAccess, member, managerFrom: before.managerBoardAccess, manager },
      });
    }
    return { success: true, data: { member, manager } };
  } catch (error) {
    log.error("workspace.default_access_failed", { error });
    return { success: false, error: "Couldn't save default board access" };
  }
}
