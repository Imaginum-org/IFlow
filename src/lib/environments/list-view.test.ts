import { test } from "node:test";
import assert from "node:assert/strict";
import { environmentAccessWhere, environmentListItem, type EnvironmentRow } from "./list-view";

const u = (id: string) => ({ id, displayName: id.toUpperCase(), avatarColor: "#000000" });
const env: EnvironmentRow = {
  id: "e1",
  name: "Production",
  createdAt: new Date("2026-12-01T00:00:00Z"),
  project: { name: "Web" },
  createdBy: u("admin"),
  allowedUsers: [u("reader")],
  writeUsers: [u("writer")],
  _count: { variables: 7 },
};

test("people only get the environments they can view or edit; admins get all", () => {
  assert.deepEqual(environmentAccessWhere({ id: "a", isAdmin: true }), {});
  assert.deepEqual(environmentAccessWhere({ id: "u", isAdmin: false }), { OR: [{ allowedUsers: { some: { id: "u" } } }, { writeUsers: { some: { id: "u" } } }] });
});

test("details stay blank for a viewer without access, whatever the query returned", () => {
  const item = environmentListItem(env, { id: "stranger", isAdmin: false });
  assert.deepEqual(item, {
    id: "e1",
    name: "Production",
    createdAt: "2026-12-01T00:00:00.000Z",
    project: { name: "Web" },
    hasAccess: false,
    hasWriteAccess: false,
    createdBy: null,
    allowedUsers: [],
    writeUsers: [],
    _count: null,
  });
});

test("readers, writers and admins see the details", () => {
  const reader = environmentListItem(env, { id: "reader", isAdmin: false });
  assert.equal(reader.hasAccess, true);
  assert.equal(reader.hasWriteAccess, false);
  assert.deepEqual(reader._count, { variables: 7 });

  const writer = environmentListItem(env, { id: "writer", isAdmin: false });
  assert.equal(writer.hasAccess, true, "write access implies read");
  assert.equal(writer.hasWriteAccess, true);

  const admin = environmentListItem(env, { id: "someone", isAdmin: true });
  assert.equal(admin.hasAccess, true);
  assert.equal(admin.hasWriteAccess, true);
  assert.deepEqual(admin.allowedUsers, [u("reader")]);
});

test("no unexpected fields leak through (e.g. organizationId)", () => {
  const withExtra = { ...env, organizationId: "org1", createdById: "admin", projectId: "p1" } as EnvironmentRow;
  const item = environmentListItem(withExtra, { id: "reader", isAdmin: false });
  assert.equal("organizationId" in item, false);
  assert.equal("createdById" in item, false);
});
