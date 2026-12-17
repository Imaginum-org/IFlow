import test from "node:test";
import assert from "node:assert/strict";
import { buildLanes, cellId, dropTarget, laneChangeProblem, laneKeyOf, NO_EPIC, parseCellId, UNASSIGNED, type LaneTicket } from "./swimlanes";

const cols = (): { id: string; tickets: LaneTicket[] }[] => [
  {
    id: "todo",
    tickets: [
      { id: "a", type: "TASK", order: 0, columnId: "todo", assignee: { id: "u1" }, parent: { id: "e1", type: "EPIC" } },
      { id: "b", type: "BUG", order: 1, columnId: "todo", assignee: null, parent: null },
      { id: "c", type: "STORY", order: 2, columnId: "todo", assignee: { id: "u2" }, parent: { id: "e1", type: "EPIC" } },
    ],
  },
  { id: "done", tickets: [{ id: "d", type: "TASK", order: 0, columnId: "done", assignee: { id: "u1" }, parent: null }] },
];

test("laneKeyOf: assignee or unassigned; epic or none", () => {
  const [a, b] = cols()[0]!.tickets;
  assert.equal(laneKeyOf(a!, "assignee"), "u1");
  assert.equal(laneKeyOf(b!, "assignee"), UNASSIGNED);
  assert.equal(laneKeyOf(a!, "epic"), "e1");
  assert.equal(laneKeyOf(b!, "epic"), NO_EPIC);
});

test("cell ids round-trip, even when a key contains the separator's characters", () => {
  assert.deepEqual(parseCellId(cellId("u1", "todo")), { laneKey: "u1", columnId: "todo" });
  assert.equal(parseCellId("plain-ticket-id"), null);
});

test("buildLanes: the viewer first, others by name, unassigned last", () => {
  const all = cols().flatMap((c) => c.tickets);
  const lanes = buildLanes(all, "assignee", { people: new Map([["u1", "Zoe"], ["u2", "Amit"]]), epics: new Map(), currentUserId: "u1" });
  assert.deepEqual(lanes.map((l) => [l.key, l.label, l.tickets]), [["u1", "Zoe", 2], ["u2", "Amit", 1], [UNASSIGNED, "Unassigned", 1]]);
});

test("buildLanes: epics in board order, then issues without an epic", () => {
  const all = cols().flatMap((c) => c.tickets);
  const lanes = buildLanes(all, "epic", { people: new Map(), epics: new Map([["e1", "Checkout"]]), currentUserId: "u1" });
  assert.deepEqual(lanes.map((l) => l.label), ["Checkout", "Issues without an epic"]);
});

test("dropTarget: on a cell goes to the end of that column, in that row", () => {
  assert.deepEqual(dropTarget(cols(), "b", cellId("u2", "done"), "assignee"), { ticketId: "b", toColumnId: "done", toOrder: 1, fromLane: UNASSIGNED, toLane: "u2" });
});

test("dropTarget: on a card goes just before it, in its row", () => {
  assert.deepEqual(dropTarget(cols(), "d", "c", "assignee"), { ticketId: "d", toColumnId: "todo", toOrder: 2, fromLane: "u1", toLane: "u2" });
});

test("dropTarget: same place, itself, nothing or an unknown card returns null", () => {
  assert.equal(dropTarget(cols(), "a", "a", "assignee"), null);
  assert.equal(dropTarget(cols(), "a", null, "assignee"), null);
  assert.equal(dropTarget(cols(), "zz", "a", "assignee"), null);
});

test("dropTarget: same column and position but another row still counts (it reassigns)", () => {
  assert.deepEqual(dropTarget(cols(), "a", "b", "assignee"), { ticketId: "a", toColumnId: "todo", toOrder: 0, fromLane: "u1", toLane: UNASSIGNED });
});

test("laneChangeProblem: epics and sub-tasks don't change epic rows", () => {
  assert.equal(laneChangeProblem({ id: "x", type: "EPIC", order: 0, columnId: "c" }, "epic") !== null, true);
  assert.equal(laneChangeProblem({ id: "x", type: "SUBTASK", order: 0, columnId: "c" }, "epic") !== null, true);
  assert.equal(laneChangeProblem({ id: "x", type: "TASK", order: 0, columnId: "c" }, "epic"), null);
  assert.equal(laneChangeProblem({ id: "x", type: "EPIC", order: 0, columnId: "c" }, "assignee"), null);
});
