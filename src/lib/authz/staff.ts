/**
 * Database-backed check for actions where one user changes another user's
 * account (rule: ./staff-policy.ts). Call it after the role check and before
 * the write, with the target's id.
 */
import { prisma } from "@/lib/prisma";
import { log } from "@/lib/log";
import { canManageTargetUser, StaffTargetError } from "./staff-policy";

export { canManageTargetUser, StaffTargetError, STAFF_TARGET_ERROR } from "./staff-policy";

/**
 * Throws StaffTargetError when the target is IFlow staff and the actor isn't.
 * Returns false when the target doesn't exist in the caller's company (callers
 * answer "User not found"), true otherwise.
 *
 * The actor's staff flag is re-read from the database (not trusted from the
 * session token) whenever the target is staff, so a stale token can't pass.
 */
export async function assertCanManageUser(actorId: string, targetId: string): Promise<boolean> {
  const target = await prisma.user.findUnique({ where: { id: targetId }, select: { isPlatformAdmin: true } });
  if (!target) return false;
  if (!target.isPlatformAdmin) return true;
  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { isPlatformAdmin: true, isActive: true } });
  const actorIsStaff = !!actor?.isActive && actor.isPlatformAdmin;
  if (!canManageTargetUser({ isPlatformAdmin: actorIsStaff }, target)) {
    log.warn("authz.staff_target.denied", { actorId, targetId });
    throw new StaffTargetError();
  }
  return true;
}
