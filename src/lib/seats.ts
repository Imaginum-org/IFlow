import { prisma, prismaFor, type ScopedPrisma } from "@/lib/prisma";

export type SeatUsage = {
  /** null = no limit on this plan */
  limit: number | null;
  active: number;
  pendingInvites: number;
  /** seats left for new people (null = unlimited) */
  free: number | null;
};

/** Seats used by active members plus unexpired, unaccepted invitations. */
export async function getSeatUsage(orgId?: string): Promise<SeatUsage> {
  const db: ScopedPrisma = orgId ? prismaFor(orgId) : prisma;
  const [org, active, pendingInvites] = await Promise.all([
    db.organization.findFirst({ select: { seatLimit: true } }),
    db.user.count({ where: { isActive: true } }),
    db.invitation.count({ where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } } }),
  ]);
  const limit = org?.seatLimit ?? null;
  return {
    limit,
    active,
    pendingInvites,
    free: limit === null ? null : Math.max(0, limit - active - pendingInvites),
  };
}

export function seatLimitMessage(usage: SeatUsage): string {
  return `Your plan includes ${usage.limit} seats and all are in use (${usage.active} members, ${usage.pendingInvites} pending invites). Remove someone or upgrade your plan.`;
}
