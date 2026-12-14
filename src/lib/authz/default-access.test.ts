import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultBoardIds, defaultFor, defaultMemberIds, getsBoardByDefault, OPEN_DEFAULTS, type AccessDefaults, type BoardRef, type Person } from "./default-access";

const boards: BoardRef[] = [
  { id: "dev", department: "DEV" },
  { id: "design", department: "DESIGN" },
  { id: "all-hands", department: "GENERAL" },
];
const dev: Person = { id: "u1", role: "MEMBER", department: "DEV" };
const lead: Person = { id: "u2", role: "MANAGER", department: "DESIGN" };
const admin: Person = { id: "u3", role: "ADMIN", department: "MARKETING" };

test("the default stays as before: everyone gets every board", () => {
  for (const p of [dev, lead, admin]) assert.deepEqual(defaultBoardIds(p, boards, OPEN_DEFAULTS), ["dev", "design", "all-hands"]);
});

test("by department: own department's boards plus General ones", () => {
  const d: AccessDefaults = { member: "DEPARTMENT", manager: "ALL" };
  assert.deepEqual(defaultBoardIds(dev, boards, d), ["dev", "all-hands"]);
  assert.deepEqual(defaultBoardIds(lead, boards, d), ["dev", "design", "all-hands"]);
  assert.deepEqual(defaultBoardIds({ ...dev, department: "GENERAL" }, boards, d), ["all-hands"]);
});

test("none: no boards, except for admins who always see everything", () => {
  const d: AccessDefaults = { member: "NONE", manager: "NONE" };
  assert.deepEqual(defaultBoardIds(dev, boards, d), []);
  assert.deepEqual(defaultBoardIds(lead, boards, d), []);
  assert.equal(defaultFor("ADMIN", d), "ALL");
  assert.deepEqual(defaultBoardIds(admin, boards, d), ["dev", "design", "all-hands"]);
});

test("a new board opens to the people the rule gives it to (active only)", () => {
  const d: AccessDefaults = { member: "DEPARTMENT", manager: "NONE" };
  const people: Person[] = [dev, lead, admin, { id: "u4", role: "MEMBER", department: "DESIGN" }, { id: "u5", role: "MEMBER", department: "DEV", isActive: false }];
  assert.deepEqual(defaultMemberIds({ department: "DEV" }, people, d), ["u1", "u3"]);
  assert.deepEqual(defaultMemberIds({ department: "GENERAL" }, people, d), ["u1", "u3", "u4"]);
  assert.equal(getsBoardByDefault(lead, { department: "DESIGN" }, d), false);
});
