"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { inviteSchema, isId } from "@/lib/validators";
import { rateLimit } from "@/lib/rate-limit";
import { DAY, newToken } from "@/lib/tokens";
import { APP_URL_UNAVAILABLE, appUrlOrNull } from "@/lib/app-url";
import { emailConfigured, sendEmail } from "@/lib/email/send";
import { inviteMessage } from "@/lib/email/templates";
import { getCachedBranding } from "@/lib/queries";
import { getSeatUsage, lockOrganization, seatLimitMessage, seatUsageIn, type SeatUsage } from "@/lib/seats";
import { audit } from "@/lib/audit";
import { log, logId } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };

/** The company logo as a full URL for emails, or null without one (the email then shows the name only). */
async function absoluteLogoUrl(base: string): Promise<string | null> {
  try {
    const { logoUrl } = await getCachedBranding();
    return logoUrl ? `${base}${logoUrl}` : null;
  } catch {
    return null;
  }
}

export type CreatedInvite = { email: string; link: string; emailed: boolean };
export type SkippedInvite = { email: string; reason: string };

const INVITE_TTL = 7 * DAY;

async function requireAdmin() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");
  if (session.user.role !== "ADMIN") throw new Error("Admin only");
  return session;
}

class SeatsFullError extends Error {
  constructor(usage: SeatUsage) {
    super(seatLimitMessage(usage));
  }
}

const knownError = (e: unknown) =>
  e instanceof SeatsFullError
    ? e.message
    : e instanceof Error && (e.message === "Unauthorized" || e.message === "Admin only")
      ? e.message
      : null;

/**
 * Invite people by email. Returns a copyable link for each invite; emails are
 * also sent when email is configured AND the inviting admin's own email is
 * confirmed (so a fresh, unverified sign-up can't be used to spam strangers).
 */
export async function createInvitations(input: {
  emails: string[];
  role: "ADMIN" | "MANAGER" | "MEMBER";
  department: "DEV" | "DESIGN" | "MARKETING" | "GENERAL";
}): Promise<Result<{ invited: CreatedInvite[]; skipped: SkippedInvite[] }>> {
  try {
    const session = await requireAdmin();
    const parsed = inviteSchema.safeParse({ ...input, emails: Array.from(new Set((input.emails ?? []).map((e) => e.trim().toLowerCase()))) });
    if (!parsed.success) return { success: false, error: parsed.error.errors[0]?.message ?? "Check the emails" };
    const { emails, role, department } = parsed.data;

    if (!(await rateLimit(`invite:org:${session.user.orgId}`, 200, DAY)).ok) {
      return { success: false, error: "Daily invite limit reached. Try again tomorrow or contact support." };
    }

    const members = await prisma.user.findMany({ where: { email: { in: emails } }, select: { email: true } });
    const memberEmails = new Set(members.map((m) => m.email));
    const skipped: SkippedInvite[] = emails.filter((e) => memberEmails.has(e)).map((email) => ({ email, reason: "Already a member" }));
    const toInvite = emails.filter((e) => !memberEmails.has(e));

    // Re-inviting someone replaces their pending invite instead of using another seat.
    const pending = await prisma.invitation.findMany({
      where: { email: { in: toInvite }, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true },
    });
    const seats = await getSeatUsage();
    if (seats.free !== null && toInvite.length - pending.length > seats.free) {
      return { success: false, error: seatLimitMessage(seats) };
    }

    const base = await appUrlOrNull();
    if (!base) return { success: false, error: APP_URL_UNAVAILABLE };
    const canEmail = emailConfigured() && session.user.hasVerifiedEmail;
    const invited: CreatedInvite[] = [];
    await prisma.$transaction(async (tx) => {
      // Re-check seats under the company lock, so concurrent invites can't
      // overshoot the plan's seats (QA-12). The check above is only a fast path.
      await lockOrganization(tx);
      const stillPending = await tx.invitation.findMany({
        where: { email: { in: toInvite }, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        select: { id: true },
      });
      const locked = await seatUsageIn(tx);
      if (locked.free !== null && toInvite.length - stillPending.length > locked.free) throw new SeatsFullError(locked);
      if (stillPending.length) {
        await tx.invitation.updateMany({ where: { id: { in: stillPending.map((p) => p.id) } }, data: { revokedAt: new Date() } });
      }
      for (const email of toInvite) {
        const { token, hash } = newToken();
        await tx.invitation.create({
          data: { email, role, department, tokenHash: hash, invitedById: session.user.id, expiresAt: new Date(Date.now() + INVITE_TTL) },
        });
        invited.push({ email, link: `${base}/invite/${token}`, emailed: canEmail });
      }
    });

    if (canEmail && invited.length) {
      const inviterName = session.user.displayName;
      const orgName = session.user.orgName;
      const logoUrl = await absoluteLogoUrl(base);
      after(async () => {
        for (const i of invited) await sendEmail(inviteMessage({ to: i.email, inviterName, orgName, url: i.link, logoUrl }));
      });
    }
    await audit({ actorId: session.user.id, action: "member.invited", meta: { emails: toInvite, role, department } });
    revalidatePath("/people");
    return { success: true, data: { invited, skipped } };
  } catch (e) {
    const known = knownError(e);
    if (known) return { success: false, error: known };
    log.error("invite.create_failed", { error: e });
    return { success: false, error: "Couldn't create the invites" };
  }
}

export async function revokeInvitation(input: { invitationId: string }): Promise<Result<void>> {
  try {
    const session = await requireAdmin();
    if (!isId(input?.invitationId)) return { success: false, error: "Invite not found or already used" };
    const res = await prisma.invitation.updateMany({
      where: { id: input.invitationId, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (res.count === 0) return { success: false, error: "Invite not found or already used" };
    await audit({ actorId: session.user.id, action: "member.invite_revoked", targetType: "Invitation", targetId: input.invitationId });
    revalidatePath("/people");
    return { success: true, data: undefined };
  } catch (e) {
    const known = knownError(e);
    if (known) return { success: false, error: known };
    log.error("invite.revoke_failed", { error: e, invitationId: logId(input?.invitationId) });
    return { success: false, error: "Couldn't revoke the invite" };
  }
}

/** New link (the old one stops working) and a fresh 7-day expiry. */
export async function resendInvitation(input: { invitationId: string }): Promise<Result<CreatedInvite>> {
  try {
    const session = await requireAdmin();
    if (!isId(input?.invitationId)) return { success: false, error: "Invite not found or already used" };
    const inv = await prisma.invitation.findFirst({
      where: { id: input.invitationId, acceptedAt: null, revokedAt: null },
      select: { id: true, email: true },
    });
    if (!inv) return { success: false, error: "Invite not found or already used" };
    const base = await appUrlOrNull();
    if (!base) return { success: false, error: APP_URL_UNAVAILABLE };
    const { token, hash } = newToken();
    await prisma.invitation.update({
      where: { id: inv.id },
      data: { tokenHash: hash, expiresAt: new Date(Date.now() + INVITE_TTL), invitedById: session.user.id },
    });
    const link = `${base}/invite/${token}`;
    const canEmail = emailConfigured() && session.user.hasVerifiedEmail;
    if (canEmail) {
      const msg = inviteMessage({ to: inv.email, inviterName: session.user.displayName, orgName: session.user.orgName, url: link, logoUrl: await absoluteLogoUrl(base) });
      after(() => sendEmail(msg));
    }
    revalidatePath("/people");
    return { success: true, data: { email: inv.email, link, emailed: canEmail } };
  } catch (e) {
    const known = knownError(e);
    if (known) return { success: false, error: known };
    log.error("invite.resend_failed", { error: e, invitationId: logId(input?.invitationId) });
    return { success: false, error: "Couldn't resend the invite" };
  }
}
