"use server";

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { Prisma } from "@prisma/client";
import { basePrisma } from "@/lib/db/base";
import { orgAllowsSignIn } from "@/lib/auth";
import { acceptInviteSchema } from "@/lib/validators";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { HOUR, hashToken } from "@/lib/tokens";
import { usernameFromEmail } from "@/lib/slug";
import { pickAvatarColor, uniqueUsername } from "./workspace";
import { boardsForNewPerson } from "@/lib/default-access-db";

export type AcceptResult = { ok: true; email: string } | { ok: false; error: string; field?: string };

const INVALID: AcceptResult = { ok: false, error: "This invite is no longer valid. Ask your admin to send a new one." };
const NO_SEATS: AcceptResult = { ok: false, error: "This workspace has no free seats. Ask your admin to free one up or upgrade." };

/**
 * Creates the invited person's account inside the inviting organization.
 * The invite is consumed atomically, so a link can only ever create one account.
 */
export async function acceptInvite(input: unknown): Promise<AcceptResult> {
  const parsed = acceptInviteSchema.safeParse(input);
  if (!parsed.success) {
    const i = parsed.error.errors[0];
    return { ok: false, error: i?.message ?? "Check the form", field: i ? String(i.path[0] ?? "") : undefined };
  }
  const { token, displayName, password } = parsed.data;

  const ip = clientIp(await headers());
  if (!(await rateLimit(`invite-accept:ip:${ip}`, 20, HOUR)).ok) return { ok: false, error: "Too many attempts. Try again later." };

  const inv = await basePrisma.invitation.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { organization: { select: { id: true, status: true, seatLimit: true } } },
  });
  if (!inv || inv.acceptedAt || inv.revokedAt || inv.expiresAt < new Date()) return INVALID;
  if (!orgAllowsSignIn(inv.organization.status)) {
    return { ok: false, error: "This workspace isn't available right now. Contact the person who invited you." };
  }

  // v1: one workspace per account, and email is the global sign-in identity.
  const existing = await basePrisma.user.findUnique({ where: { email: inv.email }, select: { id: true } });
  if (existing) {
    return {
      ok: false,
      error: "An IFlow account with this email already exists. Sign in with it, or ask your admin to invite a different address.",
    };
  }

  if (inv.organization.seatLimit !== null) {
    const active = await basePrisma.user.count({ where: { organizationId: inv.organizationId, isActive: true } });
    if (active >= inv.organization.seatLimit) return NO_SEATS;
  }

  const [passwordHash, username] = await Promise.all([
    bcrypt.hash(password, 12),
    uniqueUsername(usernameFromEmail(inv.email)),
  ]);

  try {
    const created = await basePrisma.$transaction(async (tx) => {
      // Lock the company row, then re-check seats: two invites accepted at
      // once can't both take the last seat (QA-12).
      if (inv.organization.seatLimit !== null) {
        const org = await tx.organization.update({
          where: { id: inv.organizationId },
          data: { updatedAt: new Date() },
          select: { seatLimit: true },
        });
        const active = await tx.user.count({ where: { organizationId: inv.organizationId, isActive: true } });
        if (org.seatLimit !== null && active >= org.seatLimit) return "no-seats" as const;
      }
      const claimed = await tx.invitation.updateMany({
        where: { id: inv.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        data: { acceptedAt: new Date() },
      });
      if (claimed.count !== 1) return null;
      // The company's default board access for this role (Admin → Default board access); admins
      // adjust it afterwards in People → Manage access.
      const boards = await boardsForNewPerson(tx, inv.organizationId, { role: inv.role, department: inv.department });
      const user = await tx.user.create({
        data: {
          organizationId: inv.organizationId,
          email: inv.email,
          // The link was delivered to this address, so it counts as confirmed.
          emailVerifiedAt: new Date(),
          username,
          displayName,
          passwordHash,
          role: inv.role,
          department: inv.department,
          mustChangePassword: false,
          avatarColor: pickAvatarColor(),
          accessibleBoards: { connect: boards },
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId: inv.organizationId,
          actorId: user.id,
          action: "member.joined",
          targetType: "User",
          targetId: user.id,
          meta: { invitationId: inv.id, role: inv.role },
        },
      });
      return user;
    });
    if (created === "no-seats") return NO_SEATS;
    if (!created) return INVALID;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { ok: false, error: "An account with this email was just created. Try signing in." };
    }
    throw e;
  }
  return { ok: true, email: inv.email };
}
