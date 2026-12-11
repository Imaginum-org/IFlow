import { test } from "node:test";
import assert from "node:assert/strict";
import { canManageTargetUser, StaffTargetError, STAFF_TARGET_ERROR } from "./staff-policy";

const staff = { isPlatformAdmin: true };
const customer = { isPlatformAdmin: false };

test("a company admin may manage ordinary members", () => {
  assert.equal(canManageTargetUser(customer, customer), true);
});

test("a company admin may NOT manage an IFlow staff account (QA-02)", () => {
  assert.equal(canManageTargetUser(customer, staff), false);
});

test("staff may manage staff and ordinary members", () => {
  assert.equal(canManageTargetUser(staff, staff), true);
  assert.equal(canManageTargetUser(staff, customer), true);
});

test("a missing or non-boolean actor flag is never treated as staff", () => {
  assert.equal(canManageTargetUser({ isPlatformAdmin: undefined as unknown as boolean }, staff), false);
  assert.equal(canManageTargetUser({ isPlatformAdmin: "true" as unknown as boolean }, staff), false);
});

test("StaffTargetError carries the fixed message", () => {
  const e = new StaffTargetError();
  assert.equal(e.message, STAFF_TARGET_ERROR);
  assert.equal(e.name, "StaffTargetError");
});
