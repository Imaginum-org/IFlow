"use server";

import { auth, invalidateProfile } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  createUserSchema,
  deactivateUserSchema,
  resetPasswordSchema,
  updateOwnPasswordSchema,
} from "@/lib/validators";
import type { User } from "@prisma/client";
import { Prisma, Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { revalidateUsersCache } from "@/lib/cached";
import { getSeatUsage, seatLimitMessage } from "@/lib/seats";
import { audit } from "@/lib/audit";

type Result<T> = { success: true; data: T } | { success: false; error: string };

/** What the browser may see about a user: no password hash, no internal security fields. */
type SafeUser = Omit<User, "passwordHash" | "sessionVersion" | "isPlatformAdmin">;

function toSafeUser(user: User): SafeUser {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { passwordHash: _p, sessionVersion: _s, isPlatformAdmin: _a, ...safe } = user;
  return safe;
}

const BCRYPT_COST = 12;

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

    const passwordHash = await bcrypt.hash(tempPassword, BCRYPT_COST);

    let user;
    try {
      user = await prisma.user.create({
        data: {
          username,
          passwordHash,
          displayName,
          department,
          role,
          mustChangePassword: true,
        },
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
    console.error("createUser error:", error);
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

    await prisma.user.update({
      where: { id: userId },
      data: { isActive: false },
    });
    invalidateProfile(userId);
    await audit({ actorId: session.user.id, action: "member.deactivated", targetType: "User", targetId: userId });

    await revalidateUsersCache();
    return { success: true, data: undefined };
  } catch (error) {
    if (error instanceof Error && error.message === "Admin only") {
      return { success: false, error: "Admin only" };
    }
    console.error("deactivateUser error:", error);
    return { success: false, error: "Failed to deactivate user" };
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
    console.error("resetPassword error:", error);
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

    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, isActive: true },
    });
    if (!target) return { success: false, error: "User not found" };

    // Never demote/deactivate-path the last active admin
    if (target.role === Role.ADMIN && newRole !== Role.ADMIN) {
      const adminCount = await prisma.user.count({
        where: { role: Role.ADMIN, isActive: true },
      });
      if (adminCount <= 1) {
        return { success: false, error: "Cannot demote the last active admin" };
      }
    }

    await prisma.user.update({
      where: { id: userId },
      data: { role: newRole },
    });
    invalidateProfile(userId);
    await audit({ actorId: session.user.id, action: "member.role_changed", targetType: "User", targetId: userId, meta: { from: target.role, to: newRole } });

    await revalidateUsersCache();
    return { success: true, data: undefined };
  } catch (error) {
    if (error instanceof Error && error.message === "Admin only") {
      return { success: false, error: "Admin only" };
    }
    console.error("updateUserRole error:", error);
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
    console.error("updateOwnPassword error:", error);
    return { success: false, error: "Failed to update password" };
  }
}
