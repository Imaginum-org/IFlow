import test from "node:test";
import assert from "node:assert/strict";
import { keyboardMove, virtualIndex, KEY_DIRECTIONS } from "./board-keyboard";
import { computeDragEnd, moveAcrossColumns } from "./board-dnd";

const cols = () => [
  { id: "todo", ticketIds: ["a", "b", "c"] },
  { id: "doing", ticketIds: ["d"] },
  { id: "done", ticketIds: [] as string[] },
];

test("arrow keys map to directions; other keys don't", () => {
  assert.equal(KEY_DIRECTIONS.ArrowRight, "right");
  assert.equal(KEY_DIRECTIONS.ArrowUp, "up");
  assert.equal(KEY_DIRECTIONS.Space, undefined);
});

test("virtualIndex follows the hovered card, else the card's own slot", () => {
  const todo = cols()[0];
  assert.equal(virtualIndex(todo, "a", "c"), 2);
  assert.equal(virtualIndex(todo, "b", "b"), 1);
  assert.equal(virtualIndex(todo, "b", null), 1);
  assert.equal(virtualIndex(todo, "b", "todo"), 1); // over its own column
});

test("Right moves to the next column at the same position", () => {
  assert.deepEqual(keyboardMove(cols(), "a", "a", "right"), { kind: "across", columnId: "doing", beforeId: "d", index: 0 });
});

test("Right appends when the next column is shorter or empty", () => {
  assert.deepEqual(keyboardMove(cols(), "c", "c", "right"), { kind: "across", columnId: "doing", beforeId: null, index: 1 });
  assert.deepEqual(keyboardMove(cols(), "d", "d", "right"), { kind: "across", columnId: "done", beforeId: null, index: 0 });
});

test("Right uses the position the card has been moved to, not where it started", () => {
  // a was moved down over c: it would land at index 2, so it goes to index 2 (the end) of "doing".
  assert.deepEqual(keyboardMove(cols(), "a", "c", "right"), { kind: "across", columnId: "doing", beforeId: null, index: 1 });
});

test("Left moves to the previous column; the first and last columns are edges", () => {
  assert.deepEqual(keyboardMove(cols(), "d", "d", "left"), { kind: "across", columnId: "todo", beforeId: "a", index: 0 });
  assert.equal(keyboardMove(cols(), "a", "a", "left"), null);
  const last = [...cols().slice(0, 2), { id: "done", ticketIds: ["z"] }];
  assert.equal(keyboardMove(last, "z", "z", "right"), null);
});

test("Down and Up stay in the column and stop at its ends (never jump columns)", () => {
  assert.deepEqual(keyboardMove(cols(), "a", "a", "down"), { kind: "within", columnId: "todo", overId: "b", index: 1 });
  assert.deepEqual(keyboardMove(cols(), "a", "b", "down"), { kind: "within", columnId: "todo", overId: "c", index: 2 });
  assert.equal(keyboardMove(cols(), "a", "c", "down"), null, "last position: ArrowDown does nothing");
  assert.equal(keyboardMove(cols(), "c", "a", "up"), null, "first position: ArrowUp does nothing");
  assert.equal(keyboardMove(cols(), "d", "d", "down"), null, "only card in the column");
  // Coming back to the starting slot aims at the card itself.
  assert.deepEqual(keyboardMove(cols(), "a", "b", "up"), { kind: "within", columnId: "todo", overId: "a", index: 0 });
});

test("after a cross-column move the card is over its new column and keeps its slot", () => {
  const moved = [
    { id: "todo", ticketIds: ["b", "c"] },
    { id: "doing", ticketIds: ["a", "d"] },
    { id: "done", ticketIds: [] as string[] },
  ];
  assert.deepEqual(keyboardMove(moved, "a", "doing", "down"), { kind: "within", columnId: "doing", overId: "d", index: 1 });
  assert.deepEqual(keyboardMove(moved, "a", "doing", "right"), { kind: "across", columnId: "done", beforeId: null, index: 0 });
  assert.deepEqual(keyboardMove(moved, "a", "doing", "left"), { kind: "across", columnId: "todo", beforeId: "b", index: 0 });
});

test("unknown card: no move", () => {
  assert.equal(keyboardMove(cols(), "zzz", null, "right"), null);
});

// End to end with the board's own state functions: Space, ArrowRight, Space.
test("Space, ArrowRight, Space moves the card into the next column and saves that position", () => {
  const board = [
    { id: "todo", tickets: [{ id: "a", columnId: "todo" }, { id: "b", columnId: "todo" }] },
    { id: "doing", tickets: [{ id: "d", columnId: "doing" }] },
  ];
  const model = board.map((c) => ({ id: c.id, ticketIds: c.tickets.map((t) => t.id) }));
  const move = keyboardMove(model, "b", "b", "right");
  assert.ok(move && move.kind === "across");
  const next = moveAcrossColumns(board, "b", move.beforeId ?? move.columnId)!;
  assert.deepEqual(next[1].tickets.map((t) => t.id), ["d", "b"]);
  // The board then aims `over` at the new column; dropping there keeps the card where it is.
  const drop = computeDragEnd(next, "b", move.columnId)!;
  assert.deepEqual({ toColumnId: drop.toColumnId, toOrder: drop.toOrder }, { toColumnId: "doing", toOrder: 1 });
});

test("Space, ArrowDown, Space reorders within the column", () => {
  const board = [{ id: "todo", tickets: [{ id: "a", columnId: "todo" }, { id: "b", columnId: "todo" }, { id: "c", columnId: "todo" }] }];
  const model = board.map((c) => ({ id: c.id, ticketIds: c.tickets.map((t) => t.id) }));
  const first = keyboardMove(model, "a", "a", "down")!;
  const second = keyboardMove(model, "a", first.kind === "within" ? first.overId : null, "down")!;
  assert.equal(second.kind, "within");
  const drop = computeDragEnd(board, "a", second.kind === "within" ? second.overId : null)!;
  assert.deepEqual(drop.columns[0].tickets.map((t) => t.id), ["b", "c", "a"]);
  assert.equal(drop.toOrder, 2);
});
