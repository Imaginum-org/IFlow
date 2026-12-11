import { currentOrgId, prisma, prismaFor, type ScopedPrisma, type Tx } from "@/lib/prisma";

export type SeatUsage = {
  /** null = no limit on this plan */
  limit: number | null;
  active: number;
  pendingInvites: number;
  /** seats left for new people (null = unlimited) */
  free: number | null;
};

/** Seats left for new people: null = unlimited, never below 0. */
export function freeSeats(limit: number | null, active: number, pendingInvites: number): number | null {
  return limit === null ? null : Math.max(0, limit - active - pendingInvites);
}

/** Seats used by active members plus unexpired, unaccepted invitations. */
export async function getSeatUsage(orgId?: string): Promise<SeatUsage> {
  const db: ScopedPrisma = orgId ? prismaFor(orgId) : prisma;
  return seatUsageIn(db);
}

/**
 * Seat usage read through `db`, which may be a transaction client: inside
 * lockOrganization's transaction the numbers can't change under you (QA-12).
 */
export async function seatUsageIn(db: ScopedPrisma | Tx): Promise<SeatUsage> {
  // Sequential: an interactive transaction client runs one query at a time.
  const org = await db.organization.findFirst({ select: { seatLimit: true } });
  const active = await db.user.count({ where: { isActive: true } });
  const pendingInvites = await db.invitation.count({ where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } } });
  const limit = org?.seatLimit ?? null;
  return { limit, active, pendingInvites, free: freeSeats(limit, active, pendingInvites) };
}

/**
 * Takes the company's row lock for the rest of the transaction `tx`, so
 * check-then-write sequences on company-wide counts (free seats, the last
 * active admin) can't interleave with another request doing the same (QA-12).
 * No migration needed: it is a no-op update of Organization.updatedAt, which
 * PostgreSQL row-locks until commit.
 */
export async function lockOrganization(tx: Tx): Promise<void> {
  const orgId = await currentOrgId();
  await tx.organization.update({ where: { id: orgId }, data: { updatedAt: new Date() } });
}

export function seatLimitMessage(usage: SeatUsage): string {
  return `Your plan includes ${usage.limit} seats and all are in use (${usage.active} members, ${usage.pendingInvites} pending invites). Remove someone or upgrade your plan.`;
}
