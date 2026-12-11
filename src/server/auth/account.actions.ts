"use server";

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { after } from "next/server";
import { Prisma } from "@prisma/client";
import { basePrisma } from "@/lib/db/base";
import { auth, invalidateProfile, orgAllowsSignIn } from "@/lib/auth";
import { emailSchema, resetPasswordWithTokenSchema, signupSchema } from "@/lib/validators";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { DAY, HOUR, hashToken, newToken } from "@/lib/tokens";
import { usernameFromEmail } from "@/lib/slug";
import { APP_URL_UNAVAILABLE, appUrlOrNull } from "@/lib/app-url";
import { sendEmail } from "@/lib/email/send";
import { resetPasswordMessage, verifyEmailMessage } from "@/lib/email/templates";
import { signupsOpen, TRIAL_DAYS } from "@/lib/signup-mode";
import { pickAvatarColor, seedWorkspace, uniqueOrgSlug, uniqueUsername } from "./workspace";

export type AccountResult = { ok: true } | { ok: false; error: string; field?: string };

const BCRYPT_COST = 12;

function firstIssue(err: { errors: { message: string; path: (string | number)[] }[] }): AccountResult {
  const i = err.errors[0];
  return { ok: false, error: i?.message ?? "Check the form and try again", field: i ? String(i.path[0] ?? "") : undefined };
}

async function issueVerifyToken(userId: string, email: string): Promise<string> {
  const { token, hash } = newToken();
  await basePrisma.authToken.create({
    data: { userId, purpose: "VERIFY_EMAIL", email, tokenHash: hash, expiresAt: new Date(Date.now() + DAY) },
  });
  return token;
}

// ── Sign up: a new organization and its first admin ─────────────────────────

export async function signupAction(input: unknown): Promise<AccountResult> {
  if (!signupsOpen()) return { ok: false, error: "Sign-ups are closed right now. Contact us and we'll set up your workspace." };
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) return firstIssue(parsed.error);
  const { companyName, displayName, email, password } = parsed.data;

  const ip = clientIp(await headers());
  const rl = await rateLimit(`signup:ip:${ip}`, 5, HOUR);
  if (!rl.ok) return { ok: false, error: "Too many sign-ups from this network. Try again in an hour." };

  const taken = await basePrisma.user.findUnique({ where: { email }, select: { id: true } });
  if (taken) return { ok: false, field: "email", error: "An account with this email already exists. Sign in instead." };

  // Checked before anything is created: the welcome email needs a trustworthy link base.
  const base = await appUrlOrNull();
  if (!base) return { ok: false, error: APP_URL_UNAVAILABLE };

  const [passwordHash, slug, username] = await Promise.all([
    bcrypt.hash(password, BCRYPT_COST),
    uniqueOrgSlug(companyName),
    uniqueUsername(usernameFromEmail(email)),
  ]);

  let userId: string;
  try {
    userId = await basePrisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: companyName,
          slug,
          plan: "TEAM",
          status: "TRIAL",
          trialEndsAt: new Date(Date.now() + TRIAL_DAYS * DAY),
        },
      });
      const user = await tx.user.create({
        data: {
          organizationId: org.id,
          username,
          email,
          displayName,
          passwordHash,
          role: "ADMIN",
          department: "GENERAL",
          mustChangePassword: false,
          avatarColor: pickAvatarColor(),
        },
      });
      await seedWorkspace(tx, org.id, user.id);
      await tx.auditLog.create({
        data: { organizationId: org.id, actorId: user.id, action: "workspace.created", targetType: "Organization", targetId: org.id },
      });
      return user.id;
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { ok: false, error: "That email or workspace name was taken a moment ago. Please try again." };
    }
    throw e;
  }

  const token = await issueVerifyToken(userId, email);
  after(() => sendEmail(verifyEmailMessage({ to: email, name: displayName, url: `${base}/verify-email?token=${token}`, welcomeOrg: companyName })));
  return { ok: true };
}

// ── Forgot / reset password ─────────────────────────────────────────────────

/**
 * Always answers "ok" so the form can't be used to find out who has an
 * account. Links only go to VERIFIED emails, so an unconfirmed address (e.g.
 * one a teammate typed in for calendar invites) can never take over an account.
 */
export async function requestPasswordReset(input: { email: string }): Promise<AccountResult> {
  const parsed = emailSchema.safeParse(input?.email);
  if (!parsed.success) return { ok: false, field: "email", error: "Enter a valid email address" };
  const email = parsed.data;

  const ip = clientIp(await headers());
  const [perIp, perEmail] = await Promise.all([rateLimit(`reset:ip:${ip}`, 10, HOUR), rateLimit(`reset:email:${email}`, 3, HOUR)]);
  if (!perIp.ok || !perEmail.ok) return { ok: true };

  const base = await appUrlOrNull();
  if (!base) return { ok: false, error: APP_URL_UNAVAILABLE };
  // The lookup and send happen after the response, so timing doesn't reveal whether the account exists.
  after(async () => {
    const user = await basePrisma.user.findUnique({
      where: { email },
      select: { id: true, displayName: true, isActive: true, emailVerifiedAt: true, organization: { select: { status: true } } },
    });
    if (!user || !user.isActive || !user.emailVerifiedAt || !orgAllowsSignIn(user.organization.status)) return;
    // Only the newest link works.
    await basePrisma.authToken.updateMany({
      where: { userId: user.id, purpose: "RESET_PASSWORD", usedAt: null },
      data: { usedAt: new Date() },
    });
    const { token, hash } = newToken();
    await basePrisma.authToken.create({
      data: { userId: user.id, purpose: "RESET_PASSWORD", email, tokenHash: hash, expiresAt: new Date(Date.now() + HOUR) },
    });
    await sendEmail(resetPasswordMessage({ to: email, name: user.displayName, url: `${base}/reset-password?token=${token}` }));
  });
  return { ok: true };
}

const INVALID_RESET: AccountResult = { ok: false, error: "This reset link is invalid or has expired. Ask for a new one." };

export async function resetPasswordWithToken(input: unknown): Promise<AccountResult> {
  const parsed = resetPasswordWithTokenSchema.safeParse(input);
  if (!parsed.success) return firstIssue(parsed.error);
  const { token, password } = parsed.data;

  const ip = clientIp(await headers());
  if (!(await rateLimit(`reset-use:ip:${ip}`, 20, HOUR)).ok) return { ok: false, error: "Too many attempts. Try again later." };

  const rec = await basePrisma.authToken.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { id: true, email: true, isActive: true } } },
  });
  if (!rec || rec.purpose !== "RESET_PASSWORD" || rec.usedAt || rec.expiresAt < new Date()) return INVALID_RESET;
  if (!rec.user.isActive || rec.email !== rec.user.email) return INVALID_RESET;

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  const done = await basePrisma.$transaction(async (tx) => {
    const used = await tx.authToken.updateMany({ where: { id: rec.id, usedAt: null }, data: { usedAt: new Date() } });
    if (used.count !== 1) return false;
    await tx.user.update({
      where: { id: rec.userId },
      // New password ends every existing session.
      data: { passwordHash, mustChangePassword: false, sessionVersion: { increment: 1 } },
    });
    return true;
  });
  if (!done) return INVALID_RESET;
  invalidateProfile(rec.userId);
  return { ok: true };
}

// ── Email verification ──────────────────────────────────────────────────────

const INVALID_VERIFY: AccountResult = { ok: false, error: "This confirmation link is invalid or has expired. Send a new one from the banner in IFlow." };

/**
 * Confirms an email. The person must be signed in as the account the link was
 * issued for, and the account's email must still be the address it was sent
 * to: holding someone else's link (or a stale one) confirms nothing.
 */
export async function confirmEmail(input: { token: string }): Promise<AccountResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, error: "Sign in first, then open the link again." };
  const token = typeof input?.token === "string" ? input.token : "";
  if (token.length < 20 || token.length > 200) return INVALID_VERIFY;

  const rec = await basePrisma.authToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!rec || rec.purpose !== "VERIFY_EMAIL" || rec.usedAt || rec.expiresAt < new Date() || !rec.email) return INVALID_VERIFY;
  if (rec.userId !== session.user.id) {
    return { ok: false, error: "This link was sent to a different account. Sign out, then sign in as the person it was sent to." };
  }

  const now = new Date();
  const confirmed = await basePrisma.$transaction(async (tx) => {
    // Conditional on the email still matching, so a change in between can't be confirmed by an old link.
    const u = await tx.user.updateMany({ where: { id: rec.userId, email: rec.email }, data: { emailVerifiedAt: now } });
    if (u.count !== 1) return false;
    await tx.authToken.updateMany({ where: { userId: rec.userId, purpose: "VERIFY_EMAIL", usedAt: null }, data: { usedAt: now } });
    return true;
  });
  if (!confirmed) return { ok: false, error: "Your email changed after this link was sent. Send a new link from the banner in IFlow." };
  invalidateProfile(rec.userId);
  return { ok: true };
}

/**
 * Add or change your own email. Needs the current password: a verified email
 * can reset the password, so a stolen session must not be able to plant one.
 */
export async function updateOwnEmail(input: { email: string; currentPassword: string }): Promise<AccountResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, error: "Sign in first" };
  const parsed = emailSchema.safeParse(input?.email);
  if (!parsed.success) return { ok: false, field: "email", error: "Enter a valid email address" };
  const email = parsed.data;
  const currentPassword = typeof input?.currentPassword === "string" ? input.currentPassword : "";
  const base = await appUrlOrNull();
  if (!base) return { ok: false, error: APP_URL_UNAVAILABLE };
  if (!currentPassword || currentPassword.length > 200) return { ok: false, field: "currentPassword", error: "Enter your current password" };

  if (!(await rateLimit(`email-change:user:${session.user.id}`, 5, HOUR)).ok) return { ok: false, error: "Too many attempts. Try again in an hour." };

  const user = await basePrisma.user.findUnique({
    where: { id: session.user.id },
    select: { passwordHash: true, email: true, emailVerifiedAt: true, displayName: true },
  });
  if (!user) return { ok: false, error: "Account not found" };
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) return { ok: false, field: "currentPassword", error: "That password isn't right" };
  if (user.email === email && user.emailVerifiedAt) return { ok: true };

  try {
    await basePrisma.user.update({ where: { id: session.user.id }, data: { email, emailVerifiedAt: null } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { ok: false, field: "email", error: "That email is already used by another IFlow account." };
    }
    throw e;
  }
  // Links sent to the old address stop working.
  await basePrisma.authToken.updateMany({ where: { userId: session.user.id, usedAt: null }, data: { usedAt: new Date() } });
  invalidateProfile(session.user.id);

  const token = await issueVerifyToken(session.user.id, email);
  after(() => sendEmail(verifyEmailMessage({ to: email, name: user.displayName, url: `${base}/verify-email?token=${token}` })));
  return { ok: true };
}

export async function sendVerificationEmail(): Promise<AccountResult> {
  const session = await auth();
  if (!session?.user?.id) return { ok: false, error: "Sign in first" };
  if (!(await rateLimit(`verify:user:${session.user.id}`, 3, HOUR)).ok) {
    return { ok: false, error: "We've sent a few links already. Check your inbox (and spam), or try again in an hour." };
  }
  const user = await basePrisma.user.findUnique({
    where: { id: session.user.id },
    select: { email: true, emailVerifiedAt: true, displayName: true },
  });
  if (!user?.email) return { ok: false, error: "Add an email address on your profile first." };
  if (user.emailVerifiedAt) return { ok: true };

  const base = await appUrlOrNull();
  if (!base) return { ok: false, error: APP_URL_UNAVAILABLE };
  const token = await issueVerifyToken(session.user.id, user.email);
  const to = user.email;
  after(() => sendEmail(verifyEmailMessage({ to, name: user.displayName, url: `${base}/verify-email?token=${token}` })));
  return { ok: true };
}
