import { test } from "node:test";
import assert from "node:assert/strict";
import { boardChangeValues, landingColumn, planBoardMove, type MoveColumn, type MoveSource, type MoveTarget } from "./move";
import { bestKeyMatch, keyMatchScore } from "./key-lookup";

const cols: MoveColumn[] = [
  { id: "done", name: "Done", order: 3, category: "DONE" },
  { id: "todo", name: "To do", order: 1, category: "TODO" },
  { id: "doing", name: "Doing", order: 2, category: "IN_PROGRESS" },
];
const target: MoveTarget = { id: "web", projectId: "p1", columns: cols };
const story: MoveSource = {
  id: "t1",
  type: "STORY",
  boardId: "dev",
  projectId: "p1",
  parentId: null,
  sprintId: null,
  columnCategory: "IN_PROGRESS",
  trackerManaged: false,
  childIds: [],
};

test("an issue lands in the first column of the same kind", () => {
  assert.equal(landingColumn(cols, "IN_PROGRESS")?.id, "doing");
  assert.equal(landingColumn(cols, "DONE")?.id, "done");
  // No review column on the new board: the usual column for new issues.
  assert.equal(landingColumn(cols, "IN_REVIEW")?.id, "todo");
  assert.equal(landingColumn(cols, "TODO", "done")?.id, "done");
  assert.equal(landingColumn(cols, "TODO", "elsewhere"), null);
  assert.equal(landingColumn([], "TODO"), null);
});

test("a story moves with its sub-tasks and leaves its epic and sprint", () => {
  const plan = planBoardMove({ ...story, parentId: "epic", sprintId: "s1", childIds: ["st1", "st2"] }, target);
  assert.ok(!("problem" in plan));
  assert.deepEqual(plan, { columnId: "doing", subtaskIds: ["st1", "st2"], orphanedChildIds: [], leavesParent: true, leavesSprint: true });
});

test("an epic moves alone; its issues stay and leave it", () => {
  const plan = planBoardMove({ ...story, type: "EPIC", childIds: ["a", "b"] }, target);
  assert.ok(!("problem" in plan));
  assert.deepEqual(plan.subtaskIds, []);
  assert.deepEqual(plan.orphanedChildIds, ["a", "b"]);
  assert.equal(plan.leavesParent, false);
});

test("moves that can't happen", () => {
  assert.match((planBoardMove({ ...story, type: "SUBTASK", parentId: "x" }, target) as { problem: string }).problem, /moves with its parent/);
  assert.match((planBoardMove({ ...story, boardId: "web" }, target) as { problem: string }).problem, /already on that board/);
  assert.match((planBoardMove({ ...story, trackerManaged: true }, { ...target, projectId: "p2" }) as { problem: string }).problem, /Page Tracker/);
  assert.ok(!("problem" in planBoardMove({ ...story, trackerManaged: true }, target)));
  assert.match((planBoardMove(story, { ...target, columns: [] }) as { problem: string }).problem, /no columns/);
  assert.match((planBoardMove(story, target, "nope") as { problem: string }).problem, /column/);
});

test("history values name both keys and boards", () => {
  assert.deepEqual(boardChangeValues("DEV-12", "Dev", "WEB-57", "Website"), { fromValue: "DEV-12 (Dev)", toValue: "WEB-57 (Website)" });
});

test("keys: current beats a renamed board's old key, which beats a key left behind", () => {
  const p = { boardKey: "DEV", number: 12 };
  const current = { id: "a", number: 12, board: { key: "DEV", previousKeys: [] }, keyAliases: [] };
  const renamed = { id: "b", number: 12, board: { key: "WEB", previousKeys: ["DEV"] }, keyAliases: [] };
  const moved = { id: "c", number: 57, board: { key: "OPS", previousKeys: [] }, keyAliases: [{ number: 12, board: { key: "DEV", previousKeys: [] } }] };
  assert.equal(keyMatchScore(current, p), 3);
  assert.equal(keyMatchScore(renamed, p), 2);
  assert.equal(keyMatchScore(moved, p), 1);
  assert.equal(keyMatchScore(moved, { boardKey: "DEV", number: 13 }), 0);
  assert.equal(bestKeyMatch([moved, renamed, current], p)?.id, "a");
  assert.equal(bestKeyMatch([moved, renamed], p)?.id, "b");
  assert.equal(bestKeyMatch([moved], p)?.id, "c");
  assert.equal(bestKeyMatch([], p), undefined);
  // A key left behind on a board that was later renamed still works.
  const movedRenamed = { ...moved, keyAliases: [{ number: 12, board: { key: "ENG", previousKeys: ["DEV"] } }] };
  assert.equal(keyMatchScore(movedRenamed, p), 1);
});
