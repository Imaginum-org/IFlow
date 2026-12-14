import { test } from "node:test";
import assert from "node:assert/strict";
import { buildModelMeta } from "./schema-meta";
import { scopeArgs, scopeOrganizationArgs, TenantScopeError } from "./scope";

// A tiny schema shaped like the real one: Board -> Column -> Ticket, Ticket <-> Label (m2m), User.
const f = (name: string, kind: string, type: string, relationFromFields: string[] = []) => ({
  name,
  kind,
  type,
  relationFromFields,
});
const MODELS = buildModelMeta([
  {
    name: "Organization",
    fields: [f("id", "scalar", "String"), f("boards", "object", "Board")],
  },
  {
    name: "Board",
    fields: [
      f("id", "scalar", "String"),
      f("organizationId", "scalar", "String"),
      f("organization", "object", "Organization", ["organizationId"]),
      f("columns", "object", "Column"),
      f("members", "object", "User"),
    ],
  },
  {
    name: "Column",
    fields: [
      f("id", "scalar", "String"),
      f("organizationId", "scalar", "String"),
      f("boardId", "scalar", "String"),
      f("organization", "object", "Organization", ["organizationId"]),
      f("board", "object", "Board", ["boardId"]),
      f("tickets", "object", "Ticket"),
    ],
  },
  {
    name: "Ticket",
    fields: [
      f("id", "scalar", "String"),
      f("organizationId", "scalar", "String"),
      f("columnId", "scalar", "String"),
      f("organization", "object", "Organization", ["organizationId"]),
      f("column", "object", "Column", ["columnId"]),
      f("labels", "object", "Label"),
    ],
  },
  {
    name: "Label",
    fields: [f("id", "scalar", "String"), f("organizationId", "scalar", "String"), f("tickets", "object", "Ticket")],
  },
  {
    name: "User",
    fields: [f("id", "scalar", "String"), f("organizationId", "scalar", "String"), f("boards", "object", "Board")],
  },
  { name: "SalesLead", fields: [f("id", "scalar", "String")] },
]);

const ORG = "org_a";
const run = (model: string, op: string, args: unknown) => scopeArgs(MODELS, model, op, args, ORG) as any;

test("tenant flag comes from the organizationId column", () => {
  assert.equal(MODELS.get("Ticket")!.tenant, true);
  assert.equal(MODELS.get("Organization")!.tenant, false);
  assert.equal(MODELS.get("SalesLead")!.tenant, false);
  assert.deepEqual(MODELS.get("Ticket")!.ownedRelations, ["organization", "column"]);
});

test("reads are filtered to the organization", () => {
  for (const op of ["findMany", "findFirst", "findUnique", "findUniqueOrThrow", "count", "aggregate", "groupBy"]) {
    assert.deepEqual(run("Ticket", op, { where: { id: "t1" } }).where, { id: "t1", organizationId: ORG }, op);
  }
  assert.deepEqual(run("Ticket", "findMany", undefined).where, { organizationId: ORG });
});

test("a caller cannot widen the filter to another organization", () => {
  const out = run("Ticket", "findMany", { where: { organizationId: "org_b", OR: [{ id: "x" }] } });
  assert.equal(out.where.organizationId, ORG);
  assert.deepEqual(out.where.OR, [{ id: "x" }]);
  // The caller's own condition is kept, so another company's filter matches nothing.
  assert.deepEqual(out.where.AND, [{ organizationId: "org_b" }]);
  const dm = run("Ticket", "deleteMany", { where: { organizationId: "org_b", AND: { title: "x" } } });
  assert.deepEqual(dm.where, { organizationId: ORG, AND: [{ title: "x" }, { organizationId: "org_b" }] });
  // Same company: nothing extra.
  assert.deepEqual(run("Ticket", "findFirst", { where: { organizationId: ORG } }).where, { organizationId: ORG });
});

test("deletes and bulk updates are filtered", () => {
  assert.equal(run("Ticket", "delete", { where: { id: "t1" } }).where.organizationId, ORG);
  assert.equal(run("Ticket", "deleteMany", {}).where.organizationId, ORG);
  const um = run("Ticket", "updateMany", { where: {}, data: { title: "x", organizationId: "org_b" } });
  assert.equal(um.where.organizationId, ORG);
  assert.deepEqual(um.data, { title: "x" });
});

test("unchecked create gets organizationId, overriding the caller", () => {
  const out = run("Ticket", "create", { data: { title: "x", columnId: "c1", organizationId: "org_b" } });
  assert.deepEqual(out.data, { title: "x", columnId: "c1", organizationId: ORG });
});

test("checked create (relation syntax) gets organization.connect instead", () => {
  const out = run("Ticket", "create", { data: { title: "x", column: { connect: { id: "c1" } } } });
  assert.deepEqual(out.data.organization, { connect: { id: ORG } });
  assert.equal(out.data.organizationId, undefined);
  // and the connect itself is scoped, so another org's column id does not match
  assert.deepEqual(out.data.column, { connect: { id: "c1", organizationId: ORG } });
});

test("nested creates are scoped (board with columns)", () => {
  const out = run("Board", "create", {
    data: { name: "B", columns: { create: [{ name: "To do" }, { name: "Done" }] }, members: { connect: [{ id: "u1" }] } },
  });
  assert.equal(out.data.organizationId, ORG);
  for (const c of out.data.columns.create) assert.equal(c.organizationId, ORG);
  assert.deepEqual(out.data.members.connect, [{ id: "u1", organizationId: ORG }]);
});

test("createMany and nested createMany set organizationId on every row", () => {
  const out = run("Label", "createMany", { data: [{ name: "a" }, { name: "b", organizationId: "org_b" }] });
  assert.deepEqual(out.data, [
    { name: "a", organizationId: ORG },
    { name: "b", organizationId: ORG },
  ]);
  const nested = run("Board", "create", { data: { columns: { createMany: { data: [{ name: "x" }] } } } });
  assert.deepEqual(nested.data.columns.createMany.data, [{ name: "x", organizationId: ORG }]);
});

test("update scopes where, strips org changes, and scopes nested writes", () => {
  const out = run("Ticket", "update", {
    where: { id: "t1" },
    data: {
      organizationId: "org_b",
      organization: { connect: { id: "org_b" } },
      labels: { set: [{ id: "l1" }], connect: { id: "l2" }, disconnect: [{ id: "l3" }] },
      column: { connect: { id: "c9" } },
    },
  });
  assert.deepEqual(out.where, { id: "t1", organizationId: ORG });
  assert.equal(out.data.organizationId, undefined);
  assert.equal(out.data.organization, undefined);
  assert.deepEqual(out.data.labels.set, [{ id: "l1", organizationId: ORG }]);
  assert.deepEqual(out.data.labels.connect, { id: "l2", organizationId: ORG });
  assert.deepEqual(out.data.labels.disconnect, [{ id: "l3", organizationId: ORG }]);
  assert.deepEqual(out.data.column.connect, { id: "c9", organizationId: ORG });
});

test("nested update / updateMany / deleteMany / upsert / connectOrCreate are scoped", () => {
  const out = run("Board", "update", {
    where: { id: "b1" },
    data: {
      columns: {
        update: [{ where: { id: "c1" }, data: { name: "y", organizationId: "org_b" } }],
        updateMany: { where: { name: "x" }, data: { order: 1 } },
        deleteMany: { name: "z" },
        upsert: [{ where: { id: "c2" }, create: { name: "n" }, update: { name: "u" } }],
        connectOrCreate: { where: { id: "c3" }, create: { name: "c" } },
      },
    },
  });
  const c = out.data.columns;
  assert.deepEqual(c.update[0], { where: { id: "c1", organizationId: ORG }, data: { name: "y" } });
  assert.deepEqual(c.updateMany.where, { name: "x", organizationId: ORG });
  assert.deepEqual(c.deleteMany, { name: "z", organizationId: ORG });
  assert.deepEqual(c.upsert[0].where, { id: "c2", organizationId: ORG });
  assert.equal(c.upsert[0].create.organizationId, ORG);
  assert.deepEqual(c.connectOrCreate.where, { id: "c3", organizationId: ORG });
  assert.equal(c.connectOrCreate.create.organizationId, ORG);
});

test("nested deleteMany: {} becomes an organization filter", () => {
  const out = run("Board", "update", { where: { id: "b1" }, data: { columns: { deleteMany: {} } } });
  assert.deepEqual(out.data.columns.deleteMany, { organizationId: ORG });
});

test("to-one bare nested update recurses into the data", () => {
  const out = run("Ticket", "update", {
    where: { id: "t1" },
    data: { column: { update: { name: "renamed", organizationId: "org_b" } } },
  });
  assert.deepEqual(out.data.column.update, { name: "renamed" });
});

test("upsert scopes where, create and update", () => {
  const out = run("Label", "upsert", {
    where: { id: "l1" },
    create: { name: "bug", organizationId: "org_b" },
    update: { name: "bug", organizationId: "org_b" },
  });
  assert.deepEqual(out.where, { id: "l1", organizationId: ORG });
  assert.deepEqual(out.create, { name: "bug", organizationId: ORG });
  assert.deepEqual(out.update, { name: "bug" });
});

test("caller arguments are not mutated", () => {
  const args = { where: { id: "t1" }, data: { labels: { connect: [{ id: "l1" }] } } };
  const snapshot = JSON.stringify(args);
  run("Ticket", "update", args);
  assert.equal(JSON.stringify(args), snapshot);
});

test("missing org or unknown operation is refused", () => {
  assert.throws(() => scopeArgs(MODELS, "Ticket", "findMany", {}, ""), TenantScopeError);
  assert.throws(() => run("Ticket", "someFutureOp", {}), TenantScopeError);
});

test("non-tenant models pass through scopeArgs unchanged (the client refuses them separately)", () => {
  const args = { where: { id: "s1" } };
  assert.equal(run("SalesLead", "findMany", args), args);
});

test("organization access is limited to the signed-in organization", () => {
  const out = scopeOrganizationArgs("findUnique", { where: { slug: "acme" } }, ORG) as any;
  assert.deepEqual(out.where, { slug: "acme", id: ORG });
  // Asking for another organization by id finds nothing (instead of your own row).
  const other = scopeOrganizationArgs("findUnique", { where: { id: "org_b" } }, ORG) as any;
  assert.deepEqual(other.where, { id: ORG, AND: [{ id: "org_b" }] });
  const upd = scopeOrganizationArgs("update", { where: {}, data: { name: "New", plan: "ENTERPRISE", status: "ACTIVE", seatLimit: 1e6 } }, ORG) as any;
  assert.deepEqual(upd.data, { name: "New" });
  // A customer can't schedule or cancel their own deletion; they can set default board access.
  const del = scopeOrganizationArgs("update", { where: {}, data: { deletionScheduledAt: new Date(), statusBeforeDeletion: "ACTIVE", memberBoardAccess: "NONE" } }, ORG) as any;
  assert.deepEqual(del.data, { memberBoardAccess: "NONE" });
  for (const op of ["findMany", "create", "delete", "deleteMany", "updateMany", "upsert", "count"]) {
    assert.throws(() => scopeOrganizationArgs(op, {}, ORG), TenantScopeError, op);
  }
});
