import test from "node:test";
import assert from "node:assert/strict";
import { activeBoardFilterCount, arrayMove, computeDragEnd, epicIdOf, matchesBoardFilters, moveAcrossColumns, NO_BOARD_FILTERS } from "./board-dnd";

const board = () => [
  { id: "todo", tickets: [{ id: "a", columnId: "todo" }, { id: "b", columnId: "todo" }, { id: "c", columnId: "todo" }] },
  { id: "doing", tickets: [{ id: "d", columnId: "doing" }] },
  { id: "done", tickets: [] as { id: string; columnId: string }[] },
];

const ids = (col: { tickets: { id: string }[] }) => col.tickets.map((t) => t.id);

test("arrayMove moves an item without mutating the input", () => {
  const src = ["a", "b", "c"];
  assert.deepEqual(arrayMove(src, 0, 2), ["b", "c", "a"]);
  assert.deepEqual(src, ["a", "b", "c"]);
});

test("moveAcrossColumns: onto a card in another column inserts at that card", () => {
  const next = moveAcrossColumns(board(), "a", "d")!;
  assert.deepEqual(ids(next[0]), ["b", "c"]);
  assert.deepEqual(ids(next[1]), ["a", "d"]);
  assert.equal(next[1].tickets[0].columnId, "doing");
});

test("moveAcrossColumns: onto an empty column appends", () => {
  const next = moveAcrossColumns(board(), "b", "done")!;
  assert.deepEqual(ids(next[2]), ["b"]);
  assert.equal(next[2].tickets[0].columnId, "done");
});

test("moveAcrossColumns: same column, no target or self returns null", () => {
  assert.equal(moveAcrossColumns(board(), "a", "b"), null);
  assert.equal(moveAcrossColumns(board(), "a", null), null);
  assert.equal(moveAcrossColumns(board(), "a", "a"), null);
  assert.equal(moveAcrossColumns(board(), "zzz", "done"), null);
});

test("moveAcrossColumns does not mutate its input", () => {
  const cols = board();
  moveAcrossColumns(cols, "a", "done");
  assert.deepEqual(ids(cols[0]), ["a", "b", "c"]);
  assert.deepEqual(ids(cols[2]), []);
});

test("computeDragEnd: reorder within a column reports the new index", () => {
  const res = computeDragEnd(board(), "a", "c")!;
  assert.equal(res.toColumnId, "todo");
  assert.equal(res.toOrder, 2);
  assert.deepEqual(ids(res.columns[0]), ["b", "c", "a"]);
});

test("computeDragEnd: after a cross-column drag-over, persists the card's current position", () => {
  const afterOver = moveAcrossColumns(board(), "a", "d")!;
  const res = computeDragEnd(afterOver, "a", "d")!;
  // Dropped on "d" which is now below "a" in the same column → reorder to d's index.
  assert.equal(res.toColumnId, "doing");
  assert.equal(res.toOrder, 1);
});

test("computeDragEnd: dropped on its own column id keeps its index", () => {
  const afterOver = moveAcrossColumns(board(), "b", "done")!;
  const res = computeDragEnd(afterOver, "b", "done")!;
  assert.equal(res.toColumnId, "done");
  assert.equal(res.toOrder, 0);
  assert.equal(res.columns, afterOver);
});

test("computeDragEnd: dropped on itself still persists (always returns a target)", () => {
  const res = computeDragEnd(board(), "b", "b")!;
  assert.equal(res.toColumnId, "todo");
  assert.equal(res.toOrder, 1);
});

test("computeDragEnd: dropped outside or unknown card returns null", () => {
  assert.equal(computeDragEnd(board(), "a", null), null);
  assert.equal(computeDragEnd(board(), "zzz", "todo"), null);
});

const noFilter = NO_BOARD_FILTERS;
const t = {
  id: "t1",
  title: "Fix login",
  description: "Safari only",
  priority: "HIGH",
  type: "BUG",
  updatedAt: new Date("2026-12-10T10:00:00Z"),
  assignee: { id: "u1" },
  extraAssignees: [{ user: { id: "u2" } }],
  labels: [{ id: "l1" }],
  parent: { id: "e1", type: "EPIC" },
};

test("matchesBoardFilters: no filters matches everything", () => {
  assert.equal(matchesBoardFilters(t, noFilter), true);
});

test("matchesBoardFilters: query matches title or description, case-insensitive", () => {
  assert.equal(matchesBoardFilters(t, { ...noFilter, query: "LOGIN" }), true);
  assert.equal(matchesBoardFilters(t, { ...noFilter, query: "safari" }), true);
  assert.equal(matchesBoardFilters(t, { ...noFilter, query: "chrome" }), false);
  assert.equal(matchesBoardFilters({ ...t, description: null }, { ...noFilter, query: "safari" }), false);
});

test("matchesBoardFilters: priority and assignee (primary, extra, unassigned)", () => {
  assert.equal(matchesBoardFilters(t, { ...noFilter, priorities: ["LOW"] }), false);
  assert.equal(matchesBoardFilters(t, { ...noFilter, priorities: ["LOW", "HIGH"] }), true);
  assert.equal(matchesBoardFilters(t, { ...noFilter, assigneeId: "u2" }), true);
  assert.equal(matchesBoardFilters(t, { ...noFilter, assigneeId: "u3" }), false);
  assert.equal(matchesBoardFilters(t, { ...noFilter, assigneeId: "unassigned" }), false);
  assert.equal(matchesBoardFilters({ ...t, assignee: null, extraAssignees: [] }, { ...noFilter, assigneeId: "unassigned" }), true);
});

test("matchesBoardFilters: type, label and epic (or no epic)", () => {
  assert.equal(matchesBoardFilters(t, { ...noFilter, types: ["STORY"] }), false);
  assert.equal(matchesBoardFilters(t, { ...noFilter, types: ["BUG"] }), true);
  assert.equal(matchesBoardFilters(t, { ...noFilter, labelIds: ["l2"] }), false);
  assert.equal(matchesBoardFilters(t, { ...noFilter, labelIds: ["l2", "l1"] }), true);
  assert.equal(matchesBoardFilters(t, { ...noFilter, epicIds: ["e2"] }), false);
  assert.equal(matchesBoardFilters(t, { ...noFilter, epicIds: ["e1"] }), true);
  assert.equal(matchesBoardFilters({ ...t, parent: null }, { ...noFilter, epicIds: ["none"] }), true);
  assert.equal(matchesBoardFilters(t, { ...noFilter, epicIds: ["none"] }), false);
});

test("matchesBoardFilters: only my issues and recently updated", () => {
  assert.equal(matchesBoardFilters(t, { ...noFilter, mineOf: "u2" }), true);
  assert.equal(matchesBoardFilters(t, { ...noFilter, mineOf: "u9" }), false);
  const since = new Date("2026-12-10T00:00:00Z").getTime();
  assert.equal(matchesBoardFilters(t, { ...noFilter, updatedSince: since }), true);
  assert.equal(matchesBoardFilters(t, { ...noFilter, updatedSince: since + 2 * 86_400_000 }), false);
  assert.equal(matchesBoardFilters({ ...t, updatedAt: null }, { ...noFilter, updatedSince: since }), false);
});

test("epicIdOf: parent epic, the epic itself, or none", () => {
  assert.equal(epicIdOf(t), "e1");
  assert.equal(epicIdOf({ id: "e9", type: "EPIC", parent: null }), "e9");
  assert.equal(epicIdOf({ id: "s1", type: "SUBTASK", parent: { id: "t1", type: "STORY" } }), null);
});

test("activeBoardFilterCount counts filters, not the search box", () => {
  assert.equal(activeBoardFilterCount({ ...noFilter, query: "x" }), 0);
  assert.equal(activeBoardFilterCount({ ...noFilter, types: ["BUG"], mineOf: "u1", updatedSince: 1 }), 3);
});
