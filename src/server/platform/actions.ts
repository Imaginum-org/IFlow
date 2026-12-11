"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { basePrisma } from "@/lib/db/base";
import { revalidateOrgCaches } from "@/lib/cached";
import { APP_URL_UNAVAILABLE, appUrlOrNull } from "@/lib/app-url";
import { DAY, newToken } from "@/lib/tokens";
import { emailSchema } from "@/lib/validators";
import { emailConfigured, sendEmail } from "@/lib/email/send";
import { inviteMessage } from "@/lib/email/templates";
import { invalidateProfile } from "@/lib/auth";
import { seedWorkspace, uniqueOrgSlug } from "@/server/auth/workspace";
import { requirePlatformAdmin } from "./guard";

type Result<T> = { success: true; data: T } | { success: false; error: string };

const PLANS = ["FREE", "TEAM", "BUSINESS", "ENTERPRISE"] as const;
const STATUSES = ["TRIAL", "ACTIVE", "SUSPENDED", "CLOSED"] as const;

const createSchema = z.object({
  name: z.string().trim().min(2, "Company name is too short").max(80),
  plan: z.enum(PLANS),
  seatLimit: z.number().int().min(1).max(100_000).nullable(),
  trialDays: z.number().int().min(0).max(365),
  adminEmail: emailSchema,
});

/** Staff-created workspace: starter project/board, plus an admin invite for the customer. */
export async function createWorkspace(input: z.input<typeof createSchema>): Promise<Result<{ orgId: string; inviteLink: string; emailed: boolean }>> {
  const session = await requirePlatformAdmin();
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.errors[0]?.message ?? "Check the form" };
  const { name, plan, seatLimit, trialDays, adminEmail } = parsed.data;

  const taken = await basePrisma.user.findUnique({ where: { email: adminEmail }, select: { id: true } });
  if (taken) return { success: false, error: "That email already has an IFlow account (one workspace per account in v1)." };

  const base = await appUrlOrNull();
  if (!base) return { success: false, error: APP_URL_UNAVAILABLE };
  const slug = await uniqueOrgSlug(name);
  const { token, hash } = newToken();
  const org = await basePrisma.$transaction(async (tx) => {
    const org = await tx.organization.create({
      data: {
        name,
        slug,
        plan,
        seatLimit,
        status: trialDays > 0 ? "TRIAL" : "ACTIVE",
        trialEndsAt: trialDays > 0 ? new Date(Date.now() + trialDays * DAY) : null,
      },
    });
    await seedWorkspace(tx, org.id, null);
    await tx.invitation.create({
      data: { organizationId: org.id, email: adminEmail, role: "ADMIN", department: "GENERAL", tokenHash: hash, invitedById: null, expiresAt: new Date(Date.now() + 14 * DAY) },
    });
    await tx.auditLog.create({
      data: { organizationId: org.id, actorId: null, action: "workspace.created_by_staff", meta: { staffUserId: session.user.id, plan, seatLimit } },
    });
    return org;
  });

  const inviteLink = `${base}/invite/${token}`;
  const emailed = emailConfigured();
  if (emailed) after(() => sendEmail(inviteMessage({ to: adminEmail, inviterName: "The IFlow team", orgName: name, url: inviteLink })));
  revalidatePath("/platform");
  return { success: true, data: { orgId: org.id, inviteLink, emailed } };
}

const updateSchema = z.object({
  orgId: z.string().min(1),
  name: z.string().trim().min(2).max(80),
  plan: z.enum(PLANS),
  status: z.enum(STATUSES),
  seatLimit: z.number().int().min(1).max(100_000).nullable(),
  trialEndsAt: z.string().datetime().nullable(),
});

export async function updateWorkspace(input: z.input<typeof updateSchema>): Promise<Result<void>> {
  const session = await requirePlatformAdmin();
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.errors[0]?.message ?? "Check the form" };
  const { orgId, trialEndsAt, ...data } = parsed.data;
  try {
    const before = await basePrisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { plan: true, status: true, seatLimit: true } });
    await basePrisma.$transaction([
      basePrisma.organization.update({ where: { id: orgId }, data: { ...data, trialEndsAt: trialEndsAt ? new Date(trialEndsAt) : null } }),
      basePrisma.auditLog.create({
        data: { organizationId: orgId, actorId: null, action: "workspace.updated_by_staff", meta: { staffUserId: session.user.id, before, after: { ...data, trialEndsAt } } },
      }),
    ]);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") return { success: false, error: "Workspace not found" };
    throw e;
  }
  // Suspension takes effect at each member's next request (session refresh).
  const members = await basePrisma.user.findMany({ where: { organizationId: orgId }, select: { id: true } });
  members.forEach((m) => invalidateProfile(m.id));
  await revalidateOrgCaches(orgId);
  revalidatePath("/platform");
  revalidatePath(`/platform/orgs/${orgId}`);
  return { success: true, data: undefined };
}

/** New admin invite for an existing workspace (e.g. the customer lost the first one). */
export async function createAdminInvite(input: { orgId: string; email: string }): Promise<Result<{ link: string; emailed: boolean }>> {
  const session = await requirePlatformAdmin();
  const email = emailSchema.safeParse(input.email);
  if (!email.success) return { success: false, error: "Enter a valid email" };
  const org = await basePrisma.organization.findUnique({ where: { id: input.orgId }, select: { id: true, name: true } });
  if (!org) return { success: false, error: "Workspace not found" };
  const base = await appUrlOrNull();
  if (!base) return { success: false, error: APP_URL_UNAVAILABLE };
  if (await basePrisma.user.findUnique({ where: { email: email.data }, select: { id: true } })) {
    return { success: false, error: "That email already has an IFlow account." };
  }
  const { token, hash } = newToken();
  await basePrisma.$transaction([
    basePrisma.invitation.updateMany({ where: { organizationId: org.id, email: email.data, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } }),
    basePrisma.invitation.create({
      data: { organizationId: org.id, email: email.data, role: "ADMIN", department: "GENERAL", tokenHash: hash, invitedById: null, expiresAt: new Date(Date.now() + 14 * DAY) },
    }),
    basePrisma.auditLog.create({ data: { organizationId: org.id, actorId: null, action: "member.invited_by_staff", meta: { staffUserId: session.user.id, email: email.data } } }),
  ]);
  const link = `${base}/invite/${token}`;
  const emailed = emailConfigured();
  if (emailed) after(() => sendEmail(inviteMessage({ to: email.data, inviterName: "The IFlow team", orgName: org.name, url: link })));
  revalidatePath(`/platform/orgs/${org.id}`);
  return { success: true, data: { link, emailed } };
}
