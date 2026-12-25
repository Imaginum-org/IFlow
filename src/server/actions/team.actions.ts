"use server";

/**
 * Teams: named groups of people in the company. Anyone can make one. Its members (and Admins and
 * Managers) edit it and add people; removing others and deleting is for its creator, Admins and
 * Managers. A team never gives access to boards or anything else.
 */
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { toolRefusal } from "@/lib/authz/tools";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { MAX_TEAM_DESCRIPTION, MAX_TEAM_MEMBERS, MAX_TEAM_NAME, teamRights } from "@/lib/teams";
import { idSchema } from "@/lib/validators";
import { log, logId } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };
const UNAUTHORIZED = { success: false as const, error: "Unauthorized" };
const NOT_FOUND = { success: false as const, error: "Team not found" };
const FULL = { success: false as const, error: `A team can have at most ${MAX_TEAM_MEMBERS} people` };
const isDuplicate = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
const fail = (error: unknown, event: string, message: string, id?: unknown) => {
  log.error(event, { error, teamId: logId(id) });
  return { success: false as const, error: message };
};

const details = {
  name: z.string().trim().min(1, "Give the team a name").max(MAX_TEAM_NAME, `Names can be at most ${MAX_TEAM_NAME} characters`),
  description: z.string().trim().max(MAX_TEAM_DESCRIPTION, `Descriptions can be at most ${MAX_TEAM_DESCRIPTION} characters`).optional(),
  openToJoin: z.boolean(),
};
const people = z.array(idSchema).max(MAX_TEAM_MEMBERS, FULL.error);
const createSchema = z.object({ ...details, memberIds: people });
const updateSchema = z.object({ ...details, teamId: idSchema });
const addSchema = z.object({ teamId: idSchema, userIds: people.min(1, "Choose at least one person") });
const memberSchema = z.object({ teamId: idSchema, userId: idSchema });
const firstError = (e: z.ZodError) => ({ success: false as const, error: e.errors[0]?.message ?? "Invalid input" });

/** The team and what the signed-in person may do with it. */
async function load(teamId: string) {
  const session = await auth();
  if (!session?.user?.id) return UNAUTHORIZED;
  const off = toolRefusal(session.user, "teams");
  if (off) return off;
  if (!idSchema.safeParse(teamId).success) return NOT_FOUND;
  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { id: true, name: true, openToJoin: true, createdById: true, members: { select: { userId: true } } } });
  if (!team) return NOT_FOUND;
  const memberIds = team.members.map((m) => m.userId);
  return { success: true as const, me: session.user, team, memberIds, rights: teamRights(session.user, { createdById: team.createdById, openToJoin: team.openToJoin, isMember: memberIds.includes(session.user.id) }) };
}

const activeIds = async (ids: string[]) =>
  (await prisma.user.findMany({ where: { id: { in: [...new Set(ids)] }, isActive: true }, select: { id: true } })).map((u) => u.id);

/** The person who makes a team is in it. */
export async function createTeam(input: z.input<typeof createSchema>): Promise<Result<{ id: string }>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return UNAUTHORIZED;
    const off = toolRefusal(session.user, "teams");
    if (off) return off;
    const parsed = createSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    if (!(await rateLimit(`teams:create:${session.user.id}`, 20, 60 * 60_000)).ok) return { success: false, error: "Too many new teams in an hour. Try again later." };
    const { name, description, openToJoin } = parsed.data;
    const ids = await activeIds([session.user.id, ...parsed.data.memberIds]);
    if (ids.length > MAX_TEAM_MEMBERS) return FULL;
    const team = await prisma.team.create({
      data: { name, description: description || null, openToJoin, createdById: session.user.id, members: { create: ids.map((userId) => ({ userId })) } },
      select: { id: true },
    });
    return { success: true, data: team };
  } catch (error) {
    if (isDuplicate(error)) return { success: false, error: "There's already a team with that name" };
    return fail(error, "teams.create_failed", "Couldn't create the team. Please try again.");
  }
}

export async function updateTeam(input: z.input<typeof updateSchema>): Promise<Result<{ id: string }>> {
  try {
    const parsed = updateSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const { teamId, name, description, openToJoin } = parsed.data;
    const t = await load(teamId);
    if (!t.success) return t;
    if (!t.rights.edit) return { success: false, error: "Only people in the team can change it" };
    await prisma.team.update({ where: { id: teamId }, data: { name, description: description || null, openToJoin } });
    return { success: true, data: { id: teamId } };
  } catch (error) {
    if (isDuplicate(error)) return { success: false, error: "There's already a team with that name" };
    return fail(error, "teams.update_failed", "Couldn't save the team. Please try again.", input?.teamId);
  }
}

export async function addTeamMembers(input: z.input<typeof addSchema>): Promise<Result<{ added: number }>> {
  try {
    const parsed = addSchema.safeParse(input);
    if (!parsed.success) return firstError(parsed.error);
    const t = await load(parsed.data.teamId);
    if (!t.success) return t;
    if (!t.rights.edit) return { success: false, error: "Only people in the team can add someone" };
    const ids = (await activeIds(parsed.data.userIds)).filter((id) => !t.memberIds.includes(id));
    if (t.memberIds.length + ids.length > MAX_TEAM_MEMBERS) return FULL;
    const { count } = await prisma.teamMember.createMany({ data: ids.map((userId) => ({ teamId: t.team.id, userId })), skipDuplicates: true });
    return { success: true, data: { added: count } };
  } catch (error) {
    return fail(error, "teams.add_failed", "Couldn't add them. Please try again.", input?.teamId);
  }
}

export async function joinTeam(input: { teamId: string }): Promise<Result<null>> {
  try {
    const t = await load(input?.teamId);
    if (!t.success) return t;
    if (t.memberIds.includes(t.me.id)) return { success: true, data: null };
    if (!t.rights.join) return { success: false, error: "Someone in this team has to add you" };
    if (t.memberIds.length >= MAX_TEAM_MEMBERS) return FULL;
    await prisma.teamMember.createMany({ data: [{ teamId: t.team.id, userId: t.me.id }], skipDuplicates: true });
    return { success: true, data: null };
  } catch (error) {
    return fail(error, "teams.join_failed", "Couldn't join the team. Please try again.", input?.teamId);
  }
}

/** Yourself (leaving), or someone else if you run the team. */
export async function removeTeamMember(input: z.input<typeof memberSchema>): Promise<Result<null>> {
  try {
    const parsed = memberSchema.safeParse(input);
    if (!parsed.success) return NOT_FOUND;
    const t = await load(parsed.data.teamId);
    if (!t.success) return t;
    if (parsed.data.userId !== t.me.id && !t.rights.manage) return { success: false, error: "Only the team's creator, an admin or a manager can remove someone" };
    await prisma.teamMember.deleteMany({ where: { teamId: t.team.id, userId: parsed.data.userId } });
    return { success: true, data: null };
  } catch (error) {
    return fail(error, "teams.remove_failed", "Couldn't remove them. Please try again.", input?.teamId);
  }
}

export async function deleteTeam(input: { teamId: string }): Promise<Result<null>> {
  try {
    const t = await load(input?.teamId);
    if (!t.success) return t;
    if (!t.rights.manage) return { success: false, error: "Only the team's creator, an admin or a manager can delete it" };
    await prisma.team.delete({ where: { id: t.team.id } });
    return { success: true, data: null };
  } catch (error) {
    return fail(error, "teams.delete_failed", "Couldn't delete the team. Please try again.", input?.teamId);
  }
}
