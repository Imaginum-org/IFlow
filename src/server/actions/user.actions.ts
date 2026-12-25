"use server";

import { auth, invalidateProfile } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  createUserSchema,
  deactivateUserSchema,
  resetPasswordSchema,
  updateOwnPasswordSchema,
  updateUserDetailsSchema,
} from "@/lib/validators";
import type { User } from "@prisma/client";
import { Prisma, Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { revalidateUsersCache } from "@/lib/cached";
import { getSeatUsage, lockOrganization, seatLimitMessage, seatUsageIn } from "@/lib/seats";
import { audit } from "@/lib/audit";
import { assertCanManageUser, StaffTargetError } from "@/lib/authz/staff";
import { log, logId } from "@/lib/log";
import { boardsForNewPerson } from "@/lib/default-access-db";

type Result<T> = { success: true; data: T } | { success: false; error: string };

/** What the browser may see about a user: no password hash, no internal security fields. */
type SafeUser = Omit<User, "passwordHash" | "sessionVersion" | "isPlatformAdmin">;

function toSafeUser(user: User): SafeUser {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { passwordHash: _p, sessionVersion: _s, isPlatformAdmin: _a, ...safe } = user;
  return safe;
}

const BCRYPT_COST = 12;

/** A company-wide rule refused the change; `message` is shown as is. */
class RuleError extends Error {}

async function requireAdmin() {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Unauthorized");
  if (session.user.role !== Role.ADMIN) throw new Error("Admin only");
  return session;
}

export async function createUser(input: {
  username: string;
  tempPassword: string;
  displayName: string;
  department: "DEV" | "DESIGN" | "MARKETING" | "GENERAL";
  role: "ADMIN" | "MANAGER" | "MEMBER";
}): Promise<Result<SafeUser>> {
  try {
    const session = await requireAdmin();

    const parsed = createUserSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { username, tempPassword, displayName, department, role } = parsed.data;

    const seats = await getSeatUsage();
    if (seats.free === 0) return { success: false, error: seatLimitMessage(seats) };

    const [passwordHash, boards] = await Promise.all([
      bcrypt.hash(tempPassword, BCRYPT_COST),
      // Same default as accepting an invite (Admin → Default board access); admins adjust it in People → Manage access.
      boardsForNewPerson(prisma, session.user.orgId, { role, department }),
    ]);

    let user;
    try {
      // Seat check and insert under the company lock, so two admins adding
      // people at once can't both take the last seat (QA-12).
      user = await prisma.$transaction(async (tx) => {
        await lockOrganization(tx);
        const locked = await seatUsageIn(tx);
        if (locked.free === 0) throw new RuleError(seatLimitMessage(locked));
        return tx.user.create({
          data: {
            username,
            passwordHash,
            displayName,
            department,
            role,
            mustChangePassword: true,
            accessibleBoards: { connect: boards },
          },
        });
      });
    } catch (err) {
      // Usernames are unique across all IFlow workspaces, so check the database's answer, not just this workspace.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return { success: false, error: "That username's taken. Try adding your company name, e.g. jane.acme" };
      }
      throw err;
    }

    await audit({ actorId: session.user.id, action: "member.created", targetType: "User", targetId: user.id, meta: { username, role } });
    await revalidateUsersCache();
    return { success: true, data: toSafeUser(user) };
  } catch (error) {
    if (error instanceof Error && error.message === "Admin only") {
      return { success: false, error: "Admin only" };
    }
    if (error instanceof RuleError) return { success: false, error: error.message };
    log.error("user.create_failed", { error });
    return { success: false, error: "Failed to create user" };
  }
}

export async function deactivateUser(input: {
  userId: string;
}): Promise<Result<void>> {
  try {
    const session = await requireAdmin();

    const parsed = deactivateUserSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { userId } = parsed.data;

    // Prevent self-deactivation
    if (userId === session.user.id) {
      return { success: false, error: "You can't deactivate yourself" };
    }
    if (!(await assertCanManageUser(session.user.id, userId))) return { success: false, error: "User not found" };

    await prisma.$transaction(async (tx) => {
      // Under the company lock: two admins deactivating each other at once
      // must not leave the company without an active admin (QA-12).
      await lockOrganization(tx);
      const target = await tx.user.findUnique({ where: { id: userId }, select: { role: true, isActive: true } });
      if (!target) throw new RuleError("User not found");
      if (target.role === Role.ADMIN && target.isActive) {
        const admins = await tx.user.count({ where: { role: Role.ADMIN, isActive: true } });
        if (admins <= 1) throw new RuleError("Cannot deactivate the last active admin");
      }
      await tx.user.update({
        where: { id: userId },
        // Also ends their sessions for good: reactivating the account later must not revive them.
        data: { isActive: false, sessionVersion: { increment: 1 } },
      });
    });
    invalidateProfile(userId);
    await audit({ actorId: session.user.id, action: "member.deactivated", targetType: "User", targetId: userId });

    await revalidateUsersCache();
    return { success: true, data: undefined };
  } catch (error) {
    if (error instanceof Error && error.message === "Admin only") {
      return { success: false, error: "Admin only" };
    }
    if (error instanceof StaffTargetError || error instanceof RuleError) return { success: false, error: error.message };
    log.error("user.deactivate_failed", { error, targetUserId: logId(input?.userId) });
    return { success: false, error: "Failed to deactivate user" };
  }
}

/** Lets someone who was deactivated sign in again, with the role, boards and tools they had. Takes a seat. */
export async function reactivateUser(input: { userId: string }): Promise<Result<void>> {
  try {
    const session = await requireAdmin();
    const parsed = deactivateUserSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { userId } = parsed.data;
    if (!(await assertCanManageUser(session.user.id, userId))) return { success: false, error: "User not found" };

    const changed = await prisma.$transaction(async (tx) => {
      // Under the company lock, so two admins can't both take the last seat (QA-12).
      await lockOrganization(tx);
      const target = await tx.user.findUnique({ where: { id: userId }, select: { isActive: true } });
      if (!target) throw new RuleError("User not found");
      if (target.isActive) return false;
      const seats = await seatUsageIn(tx);
      if (seats.free === 0) throw new RuleError(seatLimitMessage(seats));
      await tx.user.update({ where: { id: userId }, data: { isActive: true } });
      return true;
    });
    invalidateProfile(userId);
    if (changed) await audit({ actorId: session.user.id, action: "member.reactivated", targetType: "User", targetId: userId });
    await revalidateUsersCache();
    return { success: true, data: undefined };
  } catch (error) {
    if (error instanceof Error && error.message === "Admin only") return { success: false, error: "Admin only" };
    if (error instanceof StaffTargetError || error instanceof RuleError) return { success: false, error: error.message };
    log.error("user.reactivate_failed", { error, targetUserId: logId(input?.userId) });
    return { success: false, error: "Couldn't reactivate this person. Please try again." };
  }
}

/** A person's name and department (Admins). Boards they already have stay as they are. */
export async function updateUserDetails(input: { userId: string; displayName: string; department: "DEV" | "DESIGN" | "MARKETING" | "GENERAL" }): Promise<Result<{ displayName: string }>> {
  try {
    const session = await requireAdmin();
    const parsed = updateUserDetailsSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const { userId, displayName, department } = parsed.data;
    if (!(await assertCanManageUser(session.user.id, userId))) return { success: false, error: "User not found" };

    const before = await prisma.user.findUnique({ where: { id: userId }, select: { displayName: true, department: true } });
    if (!before) return { success: false, error: "User not found" };
    await prisma.user.update({ where: { id: userId }, data: { displayName, department } });
    invalidateProfile(userId);
    const meta = {
      ...(before.displayName !== displayName ? { nameFrom: before.displayName, nameTo: displayName } : {}),
      ...(before.department !== department ? { departmentFrom: before.department, departmentTo: department } : {}),
    };
    if (Object.keys(meta).length > 0) await audit({ actorId: session.user.id, action: "member.details_changed", targetType: "User", targetId: userId, meta });
    await revalidateUsersCache();
    return { success: true, data: { displayName } };
  } catch (error) {
    if (error instanceof Error && error.message === "Admin only") return { success: false, error: "Admin only" };
    if (error instanceof StaffTargetError) return { success: false, error: error.message };
    log.error("user.details_update_failed", { error, targetUserId: logId(input?.userId) });
    return { success: false, error: "Couldn't save the changes. Please try again." };
  }
}

export async function resetPassword(input: {
  userId: string;
  newTempPassword: string;
}): Promise<Result<void>> {
  try {
    const session = await requireAdmin();

    const parsed = resetPasswordSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { userId, newTempPassword } = parsed.data;
    if (!(await assertCanManageUser(session.user.id, userId))) return { success: false, error: "User not found" };

    const passwordHash = await bcrypt.hash(newTempPassword, BCRYPT_COST);

    await prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        mustChangePassword: true,
        // Sign the user out everywhere: the old password may be compromised.
        sessionVersion: { increment: 1 },
      },
    });
    invalidateProfile(userId);
    await audit({ actorId: session.user.id, action: "member.password_reset_by_admin", targetType: "User", targetId: userId });

    return { success: true, data: undefined };
  } catch (error) {
    if (error instanceof Error && error.message === "Admin only") {
      return { success: false, error: "Admin only" };
    }
    if (error instanceof StaffTargetError) return { success: false, error: error.message };
    log.error("user.password_reset_failed", { error, targetUserId: logId(input?.userId) });
    return { success: false, error: "Failed to reset password" };
  }
}

export async function updateUserRole(input: {
  userId: string;
  newRole: "ADMIN" | "MANAGER" | "MEMBER";
}): Promise<Result<void>> {
  try {
    const session = await requireAdmin();

    const parsed = z
      .object({ userId: z.string().cuid(), newRole: z.nativeEnum(Role) })
      .safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { userId, newRole } = parsed.data;

    if (userId === session.user.id) {
      return { success: false, error: "You cannot change your own role" };
    }
    if (!(await assertCanManageUser(session.user.id, userId))) return { success: false, error: "User not found" };

    // Check and write under the company lock: two admins demoting each other
    // at once must not leave the company without an active admin (QA-12).
    const target = await prisma.$transaction(async (tx) => {
      await lockOrganization(tx);
      const t = await tx.user.findUnique({ where: { id: userId }, select: { role: true, isActive: true } });
      if (!t) throw new RuleError("User not found");
      if (t.role === Role.ADMIN && t.isActive && newRole !== Role.ADMIN) {
        const adminCount = await tx.user.count({ where: { role: Role.ADMIN, isActive: true } });
        if (adminCount <= 1) throw new RuleError("Cannot demote the last active admin");
      }
      // The new role reaches the person's session on its next refresh (invalidateProfile below).
      await tx.user.update({ where: { id: userId }, data: { role: newRole } });
      return t;
    });
    invalidateProfile(userId);
    await audit({ actorId: session.user.id, action: "member.role_changed", targetType: "User", targetId: userId, meta: { from: target.role, to: newRole } });

    await revalidateUsersCache();
    return { success: true, data: undefined };
  } catch (error) {
    if (error instanceof Error && error.message === "Admin only") {
      return { success: false, error: "Admin only" };
    }
    if (error instanceof StaffTargetError || error instanceof RuleError) return { success: false, error: error.message };
    log.error("user.role_update_failed", { error, targetUserId: logId(input?.userId) });
    return { success: false, error: "Failed to update role" };
  }
}

export async function updateOwnPassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<Result<void>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };

    const parsed = updateOwnPasswordSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

    const { currentPassword, newPassword } = parsed.data;

    const user = await prisma.user.findUnique({ where: { id: session.user.id } });
    if (!user) return { success: false, error: "User not found" };

    const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isValid) return { success: false, error: "Current password is incorrect" };

    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);

    await prisma.user.update({
      where: { id: session.user.id },
      data: {
        passwordHash,
        mustChangePassword: false,
        // Ends every other session (the change-password page then signs in afresh).
        sessionVersion: { increment: 1 },
      },
    });
    invalidateProfile(session.user.id);

    return { success: true, data: undefined };
  } catch (error) {
    log.error("user.own_password_update_failed", { error });
    return { success: false, error: "Failed to update password" };
  }
}
