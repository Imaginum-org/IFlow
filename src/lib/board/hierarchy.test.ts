import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedChildTypes, allowedParentTypes, childProgress, parentProblem, typeChange } from "./hierarchy";

const n = (id: string, type: "EPIC" | "STORY" | "TASK" | "BUG" | "SUBTASK", boardId = "b1") => ({ id, type, boardId });

test("which types may be parents and children", () => {
  assert.deepEqual(allowedParentTypes("EPIC"), []);
  assert.deepEqual(allowedParentTypes("TASK"), ["EPIC"]);
  assert.deepEqual(allowedParentTypes("SUBTASK"), ["STORY", "TASK", "BUG"]);
  assert.deepEqual(allowedChildTypes("EPIC"), ["STORY", "TASK", "BUG"]);
  assert.deepEqual(allowedChildTypes("BUG"), ["SUBTASK"]);
  assert.deepEqual(allowedChildTypes("SUBTASK"), []);
});

test("parentProblem allows Epic › Task › Sub-task on one board only", () => {
  assert.equal(parentProblem(n("t", "TASK"), n("e", "EPIC")), null);
  assert.equal(parentProblem(n("s", "SUBTASK"), n("t", "TASK")), null);
  assert.equal(parentProblem(n("t", "TASK"), null), null);
  assert.match(parentProblem(n("s", "SUBTASK"), null)!, /needs a parent/);
  assert.match(parentProblem(n("e", "EPIC"), n("e2", "EPIC"))!, /epic can't have a parent/);
  assert.match(parentProblem(n("t", "TASK"), n("t2", "TASK"))!, /Only an epic/);
  assert.match(parentProblem(n("s", "SUBTASK"), n("e", "EPIC"))!, /story, task or bug/);
  assert.match(parentProblem(n("s", "SUBTASK"), n("s2", "SUBTASK"))!, /story, task or bug/);
  assert.match(parentProblem(n("t", "TASK"), n("e", "EPIC", "b2"))!, /same board/);
  assert.match(parentProblem(n("t", "TASK"), n("t", "EPIC"))!, /own parent/);
});

test("typeChange keeps the tree valid", () => {
  const none = { parentType: null, childTypes: [] };
  assert.deepEqual(typeChange("TASK", "BUG", none), { clearParent: false });
  assert.deepEqual(typeChange("TASK", "BUG", { parentType: "EPIC", childTypes: ["SUBTASK"] }), { clearParent: false });
  // A sub-task turned into a task leaves its parent.
  assert.deepEqual(typeChange("SUBTASK", "TASK", { parentType: "STORY", childTypes: [] }), { clearParent: true });
  // Nothing becomes a sub-task by changing type.
  assert.ok("problem" in typeChange("TASK", "SUBTASK", none));
  // An epic with issues under it can't become a task; a task with sub-tasks can't become an epic.
  assert.match((typeChange("EPIC", "TASK", { parentType: null, childTypes: ["TASK", "BUG"] }) as { problem: string }).problem, /2 issues under it/);
  assert.match((typeChange("TASK", "EPIC", { parentType: null, childTypes: ["SUBTASK"] }) as { problem: string }).problem, /1 sub-task/);
  // A task under an epic can't become an epic until it leaves.
  assert.match((typeChange("TASK", "EPIC", { parentType: "EPIC", childTypes: [] }) as { problem: string }).problem, /Remove its epic/);
  assert.deepEqual(typeChange("EPIC", "STORY", none), { clearParent: false });
  assert.deepEqual(typeChange("BUG", "BUG", { parentType: "EPIC", childTypes: ["SUBTASK"] }), { clearParent: false });
});

test("childProgress", () => {
  assert.deepEqual(childProgress(0, 0), { done: 0, total: 0, pct: 0 });
  assert.deepEqual(childProgress(2, 3), { done: 2, total: 3, pct: 67 });
  assert.deepEqual(childProgress(5, 3), { done: 3, total: 3, pct: 100 });
});
