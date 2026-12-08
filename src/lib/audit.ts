import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Company-level audit trail for admin actions (invites, role changes,
 * deactivations, settings). Written through the scoped client, so it always
 * lands in the signed-in organization. Never throws: auditing must not break
 * the action it records.
 */
export async function audit(entry: {
  actorId: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  meta?: Prisma.InputJsonValue;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: entry.actorId,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId,
        meta: entry.meta,
      },
    });
  } catch (e) {
    console.error("[audit] failed to record", entry.action, e);
  }
}
