"use server";

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCachedSession } from "@/lib/queries";
import { revalidatePath } from "next/cache";
import { DECRYPTION_FAILED, encryptValue, decryptValue, envVarAad } from "@/lib/encryption";
import { idSchema as baseIdSchema } from "@/lib/validators";
import { environmentAccessWhere, environmentListItem } from "@/lib/environments/list-view";
import { log, logId, type LogFields } from "@/lib/log";
import { audit } from "@/lib/audit";
import { hasTool, toolOffMessage } from "@/lib/tools";

// Mutations return { success, error } (the *Env* functions below): in production Next.js hides
// the message of an error THROWN from a server action, so expected failures are returned instead.

type Result<T> = { success: true; data: T } | { success: false; error: string };

/** An expected failure whose message is safe to show as is. */
class EnvError extends Error {}

async function run<T>(event: string, fn: () => Promise<T>, fields?: LogFields): Promise<Result<T>> {
  try {
    return { success: true, data: await fn() };
  } catch (e) {
    if (e instanceof EnvError) return { success: false, error: e.message };
    log.error(event, { error: e, ...fields });
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

const idSchema = baseIdSchema;
const userIdsSchema = z.array(idSchema).max(500, "Too many people selected");
/** `.env`-style names: letters, digits, `_`, `.`, `-` (no spaces or `=`). */
const keySchema = z
  .string()
  .trim()
  .min(1, "Variable key is required")
  .max(128, "Variable key is too long (max 128 characters)")
  .regex(/^[A-Za-z0-9_.-]+$/, "Variable keys may only contain letters, digits, _ . and -");
/** Keys that already exist (from before the key rules) may be re-saved as they are. */
const existingKeySchema = z.string().min(1, "Variable key is required").max(512, "Variable key is too long");
/** Big enough for certificates and CA bundles. */
const MAX_VALUE_CHARS = 128 * 1024;
const valueSchema = z.string().max(MAX_VALUE_CHARS, "A value can be at most 128 KB");
const MAX_IMPORT = 300;
/** Server actions accept 1 MB bodies; keep an import comfortably under that with a readable error. */
const MAX_IMPORT_CHARS = 900 * 1024;

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) throw new EnvError(r.error.errors[0]?.message ?? "Invalid input");
  return r.data;
}

// Utility to verify admin status
async function verifyAdmin() {
  const session = await getCachedSession();
  if (!session?.user) throw new EnvError("Unauthorized");
  if (session.user.role !== "ADMIN") throw new EnvError("Forbidden: Admin only");
  return session.user;
}

// Utility to verify environment access
async function verifyAccess(environmentId: string) {
  const session = await getCachedSession();
  if (!session?.user) throw new EnvError("Unauthorized");
  if (!hasTool(session.user, "environments")) throw new EnvError(toolOffMessage("environments"));

  if (session.user.role === "ADMIN") return session.user;

  const env = await prisma.environment.findUnique({
    where: { id: environmentId },
    include: { allowedUsers: { select: { id: true } }, writeUsers: { select: { id: true } } }
  });

  if (!env) throw new EnvError("Environment not found");

  // Write access implies viewing (matches getEnvironments).
  const hasAccess =
    env.allowedUsers.some(u => u.id === session.user!.id) ||
    env.writeUsers.some(u => u.id === session.user!.id);
  if (!hasAccess) throw new EnvError("Forbidden: You do not have access to this environment");

  return session.user;
}

async function verifyWriteAccess(environmentId: string) {
  const session = await getCachedSession();
  if (!session?.user) throw new EnvError("Unauthorized");
  if (!hasTool(session.user, "environments")) throw new EnvError(toolOffMessage("environments"));

  if (session.user.role === "ADMIN") {
    // Admins bypass the ACL, but the environment must still exist in their company.
    const n = await prisma.environment.count({ where: { id: environmentId } });
    if (n === 0) throw new EnvError("Environment not found");
    return session.user;
  }

  const env = await prisma.environment.findUnique({
    where: { id: environmentId },
    include: { writeUsers: { select: { id: true } } }
  });

  if (!env) throw new EnvError("Environment not found");

  const hasAccess = env.writeUsers.some(u => u.id === session.user!.id);
  if (!hasAccess) throw new EnvError("Forbidden: You do not have write access to this environment");

  return session.user;
}

async function assertUsersExist(ids: string[]) {
  if (ids.length === 0) return;
  const existing = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true } });
  if (existing.length !== ids.length) throw new EnvError("One or more selected users no longer exist");
}

export async function getEnvironments() {
  const session = await getCachedSession();
  if (!session?.user || !hasTool(session.user, "environments")) return [];
  const viewer = { id: session.user.id, isAdmin: session.user.role === "ADMIN" };

  // People only learn about the environments they were given; Admins see all of them.
  const envs = await prisma.environment.findMany({
    where: environmentAccessWhere(viewer),
    include: {
      createdBy: { select: { id: true, displayName: true, avatarColor: true } },
      project: { select: { name: true } },
      allowedUsers: { select: { id: true, displayName: true, avatarColor: true } },
      writeUsers: { select: { id: true, displayName: true, avatarColor: true } },
      _count: { select: { variables: true } }
    },
    orderBy: { createdAt: "desc" }
  });

  return envs.map((env) => environmentListItem(env, viewer));
}

const createEnvironmentSchema = z.object({
  name: z.string().trim().min(1, "Environment name is required").max(100, "Environment name is too long"),
  projectId: idSchema,
  allowedUserIds: userIdsSchema.optional(),
  writeUserIds: userIdsSchema.optional(),
});

async function createEnvironmentImpl(data: { name: string, projectId: string, allowedUserIds: string[], writeUserIds?: string[] }) {
  const user = await verifyAdmin();
  const input = parse(createEnvironmentSchema, data);
  const allowedUserIds = Array.from(new Set(input.allowedUserIds ?? []));
  const writeUserIds = Array.from(new Set(input.writeUserIds ?? []));

  // Validate user ids so a stale id can't wipe or break the ACL
  await assertUsersExist(Array.from(new Set([...allowedUserIds, ...writeUserIds])));
  const project = await prisma.project.count({ where: { id: input.projectId } });
  if (project === 0) throw new EnvError("Project not found");

  const env = await prisma.environment.create({
    data: {
      name: input.name,
      projectId: input.projectId,
      createdById: user.id,
      allowedUsers: {
        connect: allowedUserIds.map(id => ({ id }))
      },
      writeUsers: {
        connect: writeUserIds.map(id => ({ id }))
      }
    }
  });

  await audit({ actorId: user.id, action: "environment.created", targetType: "Environment", targetId: env.id, meta: { name: env.name } });
  revalidatePath("/environments");
  return env;
}

export async function getEnvironmentVariables(environmentId: string) {
  const envId = parse(idSchema, environmentId);
  await verifyAccess(envId);

  const variables = await prisma.environmentVariable.findMany({
    where: { environmentId: envId },
    orderBy: { key: "asc" }
  });

  // Decrypt values before sending to client
  return variables.map(v => ({
    ...v,
    value: decryptValue(v.value, envVarAad(v.environmentId, v.key))
  }));
}

/**
 * The key to store under. A key that already exists in this environment is
 * re-saved exactly as it is, even if it predates the key rules (legacy keys
 * with spaces etc.); a NEW key (creating, or renaming to a new name) must
 * pass keySchema.
 */
async function resolveKey(environmentId: string, rawKey: unknown): Promise<string> {
  const loose = parse(existingKeySchema, rawKey);
  const exists = await prisma.environmentVariable.count({ where: { environmentId, key: loose } });
  return exists > 0 ? loose : parse(keySchema, loose);
}

function guardStorableValue(key: string, value: string) {
  // Never persist the decrypt-failure placeholder back over a real secret
  if (value.includes(DECRYPTION_FAILED)) {
    throw new EnvError(`Cannot save "${key}": its current value failed to decrypt. Ask an admin to rotate it.`);
  }
}

/** Records which variables changed: their names only, never a value. */
async function auditVariables(actorId: string, environmentId: string, action: "environment.variables_saved" | "environment.variable_deleted", keys: string[]) {
  const env = await prisma.environment.findUnique({ where: { id: environmentId }, select: { name: true } });
  await audit({ actorId, action, targetType: "Environment", targetId: environmentId, meta: { name: env?.name ?? null, keys: keys.slice(0, 50), count: keys.length } });
}

/** What the browser gets back after a save: never the stored (encrypted) value. */
const SAVED_VARIABLE_SELECT = { id: true, key: true, environmentId: true, createdAt: true, updatedAt: true } as const;

async function saveEnvironmentVariableImpl(environmentId: string, key: string, value: string) {
  const envId = parse(idSchema, environmentId);
  const v = parse(valueSchema, value);
  const user = await verifyWriteAccess(envId);
  const k = await resolveKey(envId, key);
  guardStorableValue(k, v);

  const encryptedValue = encryptValue(v, envVarAad(envId, k));

  const variable = await prisma.environmentVariable.upsert({
    where: { environmentId_key: { environmentId: envId, key: k } },
    update: { value: encryptedValue },
    create: { environmentId: envId, key: k, value: encryptedValue },
    select: SAVED_VARIABLE_SELECT,
  });

  await auditVariables(user.id, envId, "environment.variables_saved", [k]);
  revalidatePath(`/environments/${envId}`);
  return variable;
}

async function deleteEnvironmentVariableImpl(id: string, environmentId: string) {
  const varId = parse(idSchema, id);
  const envId = parse(idSchema, environmentId);
  const user = await verifyWriteAccess(envId);

  // Delete only if the variable belongs to the environment the caller may write to.
  const found = await prisma.environmentVariable.findFirst({ where: { id: varId, environmentId: envId }, select: { key: true } });
  const res = await prisma.environmentVariable.deleteMany({
    where: { id: varId, environmentId: envId }
  });
  if (res.count === 0) throw new EnvError("Variable not found");
  if (found) await auditVariables(user.id, envId, "environment.variable_deleted", [found.key]);

  revalidatePath(`/environments/${envId}`);
}

/** Expected "gone" case as a readable error, not a Prisma P2025 (company-scoped client). */
async function assertEnvironmentExists(envId: string) {
  if ((await prisma.environment.count({ where: { id: envId } })) === 0) throw new EnvError("Environment not found");
}

async function deleteEnvironmentImpl(id: string) {
  const user = await verifyAdmin();
  const envId = parse(idSchema, id);
  await assertEnvironmentExists(envId);

  const gone = await prisma.environment.delete({
    where: { id: envId },
    select: { name: true },
  });
  await audit({ actorId: user.id, action: "environment.deleted", targetType: "Environment", targetId: envId, meta: { name: gone.name } });

  revalidatePath("/environments");
}

const updateAccessSchema = z.object({ id: idSchema, allowedUserIds: userIdsSchema, writeUserIds: userIdsSchema });

async function updateEnvironmentAccessImpl(id: string, allowedUserIds: string[], writeUserIds: string[] = []) {
  const user = await verifyAdmin();
  const input = parse(updateAccessSchema, { id, allowedUserIds: allowedUserIds ?? [], writeUserIds: writeUserIds ?? [] });
  const allowed = Array.from(new Set(input.allowedUserIds));
  const write = Array.from(new Set(input.writeUserIds));
  await assertUsersExist(Array.from(new Set([...allowed, ...write])));
  await assertEnvironmentExists(input.id);

  const env = await prisma.environment.update({
    where: { id: input.id },
    select: { name: true },
    data: {
      allowedUsers: {
        set: [],
        connect: allowed.map(userId => ({ id: userId }))
      },
      writeUsers: {
        set: [],
        connect: write.map(userId => ({ id: userId }))
      }
    }
  });
  await audit({
    actorId: user.id,
    action: "environment.access_changed",
    targetType: "Environment",
    targetId: input.id,
    meta: { name: env.name, canView: allowed.filter((u) => !write.includes(u)).length, canEdit: write.length },
  });
  revalidatePath('/environments');
}

const personAccessSchema = z.object({ userId: idSchema, environmentId: idSchema, level: z.enum(["none", "view", "edit"]) });

/** One person's access to one environment (Admin → a person's page). */
async function setPersonAccessImpl(input: z.input<typeof personAccessSchema>) {
  const admin = await verifyAdmin();
  const { userId, environmentId, level } = parse(personAccessSchema, input);
  await assertUsersExist([userId]);
  await assertEnvironmentExists(environmentId);
  const me = { id: userId };
  const env = await prisma.environment.update({
    where: { id: environmentId },
    data: {
      allowedUsers: level === "none" ? { disconnect: me } : { connect: me },
      writeUsers: level === "edit" ? { connect: me } : { disconnect: me },
    },
    select: { name: true },
  });
  await audit({ actorId: admin.id, action: "member.environment_access_changed", targetType: "User", targetId: userId, meta: { name: env.name, level } });
  revalidatePath("/environments");
}

const importSchema = z
  .array(z.object({ key: existingKeySchema, value: valueSchema }))
  .min(1, "No variables to import")
  .max(MAX_IMPORT, `Import at most ${MAX_IMPORT} variables at a time`);

async function saveMultipleEnvironmentVariablesImpl(environmentId: string, variables: { key: string, value: string }[]) {
  const envId = parse(idSchema, environmentId);
  const parsedVars = parse(importSchema, variables);
  if (parsedVars.reduce((n, x) => n + x.key.length + x.value.length, 0) > MAX_IMPORT_CHARS) {
    throw new EnvError("That import is too large to send at once. Split it into smaller files.");
  }
  const user = await verifyWriteAccess(envId);
  // New keys must follow the key rules; keys that already exist are kept exactly as they are.
  const existingKeys = new Set(
    (await prisma.environmentVariable.findMany({ where: { environmentId: envId, key: { in: parsedVars.map((x) => x.key) } }, select: { key: true } })).map((x) => x.key),
  );
  const vars = parsedVars.map(({ key, value }) => ({ key: existingKeys.has(key) ? key : parse(keySchema, key), value }));
  // Validate and encrypt everything up-front, then write in ONE transaction: all or nothing.
  for (const { key, value } of vars) guardStorableValue(key, value);
  const rows = vars.map(({ key, value }) => ({ key, value: encryptValue(value, envVarAad(envId, key)) }));

  const results = await prisma.$transaction(async (tx) => {
    const out = [];
    for (const { key, value } of rows) {
      out.push(
        await tx.environmentVariable.upsert({
          where: { environmentId_key: { environmentId: envId, key } },
          update: { value },
          create: { environmentId: envId, key, value },
          select: SAVED_VARIABLE_SELECT,
        }),
      );
    }
    return out;
  }, { timeout: 30_000 });
  await auditVariables(user.id, envId, "environment.variables_saved", vars.map((x) => x.key));
  revalidatePath('/environments/' + envId);
  return results;
}

// ── Mutations (result-returning) ────────────────────────────────────────────

export async function createEnv(input: { name: string; projectId: string; allowedUserIds: string[]; writeUserIds?: string[] }) {
  return run("environment.create_failed", () => createEnvironmentImpl(input), { projectId: logId(input?.projectId) });
}
export async function deleteEnv(input: { id: string }) {
  return run("environment.delete_failed", () => deleteEnvironmentImpl(input?.id), { environmentId: logId(input?.id) });
}
export async function updateEnvAccess(input: { id: string; allowedUserIds: string[]; writeUserIds?: string[] }) {
  return run("environment.access_update_failed", () => updateEnvironmentAccessImpl(input?.id, input?.allowedUserIds, input?.writeUserIds), {
    environmentId: logId(input?.id),
  });
}
export async function setPersonEnvAccess(input: { userId: string; environmentId: string; level: "none" | "view" | "edit" }) {
  return run("environment.person_access_failed", () => setPersonAccessImpl(input), { environmentId: logId(input?.environmentId) });
}
export async function saveEnvVar(input: { environmentId: string; key: string; value: string }) {
  return run("environment.variable_save_failed", () => saveEnvironmentVariableImpl(input?.environmentId, input?.key, input?.value), {
    environmentId: logId(input?.environmentId),
  });
}
export async function deleteEnvVar(input: { id: string; environmentId: string }) {
  return run("environment.variable_delete_failed", () => deleteEnvironmentVariableImpl(input?.id, input?.environmentId), {
    environmentId: logId(input?.environmentId),
    variableId: logId(input?.id),
  });
}
export async function importEnvVars(input: { environmentId: string; variables: { key: string; value: string }[] }) {
  return run("environment.variables_import_failed", () => saveMultipleEnvironmentVariablesImpl(input?.environmentId, input?.variables), {
    environmentId: logId(input?.environmentId),
  });
}
