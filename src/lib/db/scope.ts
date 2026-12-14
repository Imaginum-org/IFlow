/**
 * Pure functions that rewrite Prisma query arguments so they only touch one
 * organization's rows. No database access here, so it is unit-tested directly
 * (scope.test.ts).
 *
 * Rules:
 *  - reads, updates, deletes: `organizationId = <org>` is ANDed into `where`
 *  - creates: `organizationId` is set (or `organization: { connect }` when the
 *    input uses relation syntax), overriding anything the caller passed
 *  - nested writes (create, createMany, connectOrCreate, upsert, update,
 *    updateMany, delete, deleteMany, connect, set, disconnect) are walked, so a
 *    nested write or a `connect` by id cannot reach another organization's row
 *  - updates can never move a row to another organization
 */
import type { ModelMeta } from "./schema-meta";

type Obj = Record<string, unknown>;
type Models = ReadonlyMap<string, ModelMeta>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
/** Apply `f` to one nested-write object or to each element of a list of them. */
const each = (v: unknown, f: (x: Obj) => unknown): unknown =>
  Array.isArray(v) ? v.map((x) => (isObj(x) ? f(x) : x)) : isObj(v) ? f(v) : v;

const READ_OR_FILTER_OPS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  "delete",
  "deleteMany",
]);

export class TenantScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TenantScopeError";
  }
}

/**
 * Adds `key = value` to a where clause. A condition the caller already put on
 * that key is kept (ANDed), never overwritten: asking for another company's
 * rows must match nothing, not quietly turn into "all of my rows" (which for
 * deleteMany/updateMany would hit the wrong data).
 */
function intersectWhere(where: unknown, key: string, value: string): Obj {
  const w: Obj = isObj(where) ? where : {};
  if (!(key in w)) return { ...w, [key]: value };
  const { [key]: theirs, ...rest } = w;
  if (theirs === value || theirs === undefined) return { ...rest, [key]: value };
  const and = Array.isArray(rest.AND) ? rest.AND : rest.AND !== undefined ? [rest.AND] : [];
  return { ...rest, [key]: value, AND: [...and, { [key]: theirs }] };
}

function scopeWhere(models: Models, model: string, where: unknown, orgId: string): unknown {
  if (!models.get(model)?.tenant) return where;
  return intersectWhere(where, "organizationId", orgId);
}

function scopeCreateData(models: Models, model: string, data: unknown, orgId: string): unknown {
  const meta = models.get(model);
  if (!meta || !isObj(data)) return data;
  const out: Obj = { ...data };
  delete out.organizationId;
  delete out.organization;
  for (const [field, target] of meta.relations) {
    if (out[field] !== undefined) out[field] = scopeNested(models, target, out[field], orgId);
  }
  if (meta.tenant) {
    // Prisma has two create shapes: "checked" (relations as objects) and
    // "unchecked" (raw foreign-key ids). They cannot be mixed.
    const checked = meta.ownedRelations.some((f) => out[f] !== undefined);
    if (checked) out.organization = { connect: { id: orgId } };
    else out.organizationId = orgId;
  }
  return out;
}

function scopeUpdateData(models: Models, model: string, data: unknown, orgId: string): unknown {
  const meta = models.get(model);
  if (!meta || !isObj(data)) return data;
  const out: Obj = { ...data };
  if (meta.tenant) {
    delete out.organizationId;
    delete out.organization;
  }
  for (const [field, target] of meta.relations) {
    if (isObj(out[field])) out[field] = scopeNested(models, target, out[field], orgId);
  }
  return out;
}

function scopeCreateManyData(models: Models, model: string, data: unknown, orgId: string): unknown {
  const tenant = models.get(model)?.tenant;
  return each(data as Obj | Obj[], (d) => {
    if (!isObj(d)) return d;
    const out: Obj = { ...d };
    delete out.organizationId;
    if (tenant) out.organizationId = orgId;
    return out;
  });
}

/** Nested write operations on one relation field. */
function scopeNested(models: Models, target: string, ops: unknown, orgId: string): unknown {
  if (!isObj(ops)) return ops;
  const out: Obj = { ...ops };
  const uniq = (w: Obj) => scopeWhere(models, target, w, orgId) as Obj;

  if (out.create !== undefined) out.create = each(out.create as Obj, (d) => scopeCreateData(models, target, d, orgId) as Obj);
  if (isObj(out.createMany)) {
    out.createMany = { ...out.createMany, data: scopeCreateManyData(models, target, out.createMany.data, orgId) };
  }
  if (out.connectOrCreate !== undefined) {
    out.connectOrCreate = each(out.connectOrCreate as Obj, (c) => ({
      ...c,
      where: uniq(c.where as Obj),
      create: scopeCreateData(models, target, c.create, orgId),
    }));
  }
  if (out.connect !== undefined) out.connect = each(out.connect as Obj, uniq);
  if (out.set !== undefined) out.set = each(out.set as Obj, uniq);
  // `disconnect: true` / `delete: true` (to-one) stay as they are; object forms are filters.
  if (isObj(out.disconnect) || Array.isArray(out.disconnect)) out.disconnect = each(out.disconnect as Obj, uniq);
  if (isObj(out.delete) || Array.isArray(out.delete)) out.delete = each(out.delete as Obj, uniq);
  if (out.deleteMany !== undefined && out.deleteMany !== true) out.deleteMany = each(out.deleteMany as Obj, uniq);
  if (out.updateMany !== undefined) {
    out.updateMany = each(out.updateMany as Obj, (u) => ({
      ...u,
      where: uniq(u.where as Obj),
      data: scopeUpdateData(models, target, u.data, orgId),
    }));
  }
  if (out.update !== undefined) {
    out.update = each(out.update as Obj, (u) => {
      // `{ where?, data }` wrapper (to-many, or filtered to-one) vs bare data (to-one).
      const wrapped = isObj(u) && "data" in u && Object.keys(u).every((k) => k === "where" || k === "data");
      if (!wrapped) return scopeUpdateData(models, target, u, orgId) as Obj;
      return {
        ...u,
        ...(u.where !== undefined ? { where: uniq(u.where as Obj) } : {}),
        data: scopeUpdateData(models, target, u.data, orgId),
      };
    });
  }
  if (out.upsert !== undefined) {
    out.upsert = each(out.upsert as Obj, (u) => ({
      ...u,
      ...(u.where !== undefined ? { where: uniq(u.where as Obj) } : {}),
      create: scopeCreateData(models, target, u.create, orgId),
      update: scopeUpdateData(models, target, u.update, orgId),
    }));
  }
  return out;
}

const ORG_ALLOWED_OPS = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "update"]);

/**
 * The scoped client may read, and update settings of, the signed-in
 * organization only. Creating, deleting or listing organizations is platform
 * work (basePrisma).
 */
export function scopeOrganizationArgs(operation: string, args: unknown, orgId: string): unknown {
  if (!orgId) throw new TenantScopeError(`No organization for Organization.${operation}`);
  if (!ORG_ALLOWED_OPS.has(operation)) {
    throw new TenantScopeError(`Organization.${operation} is platform-only. Use basePrisma in platform code.`);
  }
  const a: Obj = { ...(isObj(args) ? args : {}) };
  a.where = intersectWhere(a.where, "id", orgId);
  if (operation === "update" && isObj(a.data)) {
    // Plan, status, seats, slug and a scheduled deletion are changed by IFlow staff, not by the customer.
    const {
      plan: _p,
      status: _s,
      seatLimit: _l,
      trialEndsAt: _t,
      slug: _g,
      id: _i,
      deletionScheduledAt: _d,
      statusBeforeDeletion: _b,
      ...rest
    } = a.data;
    a.data = rest;
  }
  return a;
}

/** Rewrite the arguments of one top-level Prisma operation for `orgId`. */
export function scopeArgs(models: Models, model: string, operation: string, args: unknown, orgId: string): unknown {
  const meta = models.get(model);
  if (!meta?.tenant) return args;
  if (!orgId) throw new TenantScopeError(`No organization for ${model}.${operation}`);
  const a: Obj = { ...(isObj(args) ? args : {}) };

  if (READ_OR_FILTER_OPS.has(operation)) {
    a.where = scopeWhere(models, model, a.where, orgId);
    return a;
  }
  switch (operation) {
    case "create":
      a.data = scopeCreateData(models, model, a.data, orgId);
      return a;
    case "createMany":
    case "createManyAndReturn":
      a.data = scopeCreateManyData(models, model, a.data, orgId);
      return a;
    case "update":
      a.where = scopeWhere(models, model, a.where, orgId);
      a.data = scopeUpdateData(models, model, a.data, orgId);
      return a;
    case "updateMany":
      a.where = scopeWhere(models, model, a.where, orgId);
      a.data = scopeUpdateData(models, model, a.data, orgId);
      return a;
    case "upsert":
      a.where = scopeWhere(models, model, a.where, orgId);
      a.create = scopeCreateData(models, model, a.create, orgId);
      a.update = scopeUpdateData(models, model, a.update, orgId);
      return a;
    default:
      // Unknown operation (e.g. added in a future Prisma version): refuse rather than guess.
      throw new TenantScopeError(`Operation ${operation} on ${model} is not supported by the tenant scope`);
  }
}
