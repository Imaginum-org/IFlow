import test from "node:test";
import assert from "node:assert/strict";
import { arrayMove, computeDragEnd, matchesBoardFilters, moveAcrossColumns } from "./board-dnd";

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

const noFilter = { query: "", assigneeId: "all", priority: "all" };
const t = {
  title: "Fix login",
  description: "Safari only",
  priority: "HIGH",
  assignee: { id: "u1" },
  extraAssignees: [{ user: { id: "u2" } }],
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
  assert.equal(matchesBoardFilters(t, { ...noFilter, priority: "LOW" }), false);
  assert.equal(matchesBoardFilters(t, { ...noFilter, assigneeId: "u2" }), true);
  assert.equal(matchesBoardFilters(t, { ...noFilter, assigneeId: "u3" }), false);
  assert.equal(matchesBoardFilters(t, { ...noFilter, assigneeId: "unassigned" }), false);
  assert.equal(matchesBoardFilters({ ...t, assignee: null, extraAssignees: [] }, { ...noFilter, assigneeId: "unassigned" }), true);
});
