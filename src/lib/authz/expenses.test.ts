import { test } from "node:test";
import assert from "node:assert/strict";
import { expenseAccessWhere, seesAllExpenses } from "./expenses";

test("admins and managers see every expense, members only their own", () => {
  assert.deepEqual(expenseAccessWhere({ id: "u1", role: "ADMIN" }), {});
  assert.deepEqual(expenseAccessWhere({ id: "u1", role: "MANAGER" }), {});
  assert.deepEqual(expenseAccessWhere({ id: "u1", role: "MEMBER" }), { OR: [{ payerId: "u1" }, { splits: { some: { userId: "u1" } } }] });
  assert.equal(seesAllExpenses("MEMBER"), false);
});
