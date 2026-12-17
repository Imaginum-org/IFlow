import test from "node:test";
import assert from "node:assert/strict";
import { activityVerb, breakdown, epicProgress, weekCounts, workload, WEEK_MS, type SummaryTicket } from "./summary";

const now = Date.parse("2026-12-18T12:00:00Z");
const d = (days: number) => new Date(now + days * 86_400_000);
const t = (p: Partial<SummaryTicket>): SummaryTicket => ({
  id: Math.random().toString(36).slice(2),
  type: "TASK",
  priority: "MEDIUM",
  columnId: "todo",
  assigneeId: null,
  parentId: null,
  createdAt: d(-30),
  updatedAt: d(-30),
  completedAt: null,
  dueDate: null,
  ...p,
});
const DONE = new Set(["done"]);

test("weekCounts: done, updated and created in the last 7 days; due in the next 7", () => {
  const tickets = [
    t({ columnId: "done", completedAt: d(-2), updatedAt: d(-2) }),
    t({ columnId: "done", completedAt: d(-9) }),
    t({ completedAt: d(-1) }), // reopened: not in a done column
    t({ createdAt: d(-1), updatedAt: d(-1) }),
    t({ dueDate: d(3) }),
    t({ dueDate: d(9) }),
    t({ dueDate: d(-1) }),
    t({ columnId: "done", dueDate: d(2) }),
  ];
  assert.deepEqual(weekCounts(tickets, DONE, now), { done: 1, updated: 2, created: 1, dueSoon: 1 });
  assert.equal(WEEK_MS, 604_800_000);
});

test("breakdown keeps the given order and zero rows, with rounded shares", () => {
  const slices = breakdown(["HIGH", "LOW", "HIGH"], [{ key: "URGENT", label: "Urgent" }, { key: "HIGH", label: "High" }, { key: "LOW", label: "Low" }]);
  assert.deepEqual(slices.map((s) => [s.key, s.count, s.pct]), [["URGENT", 0, 0], ["HIGH", 2, 67], ["LOW", 1, 33]]);
  assert.deepEqual(breakdown([], [{ key: "A", label: "A" }])[0], { key: "A", label: "A", count: 0, pct: 0 });
});

test("workload: open, non-epic issues per person, busiest first, unassigned last", () => {
  const tickets = [
    t({ assigneeId: "u1" }), t({ assigneeId: "u2" }), t({ assigneeId: "u2" }), t({}),
    t({ assigneeId: "u1", columnId: "done" }), t({ assigneeId: "u1", type: "EPIC" }),
  ];
  const rows = workload(tickets, DONE, new Map([["u1", "Asha"], ["u2", "Ben"]]));
  assert.deepEqual(rows.map((r) => [r.label, r.count, r.pct]), [["Ben", 2, 50], ["Asha", 1, 25], ["Unassigned", 1, 25]]);
});

test("epicProgress counts each epic's issues by kind of column", () => {
  const cat = (c: string) => ({ todo: "TODO", doing: "IN_PROGRESS", review: "IN_REVIEW", done: "DONE" })[c];
  const tickets = [t({ parentId: "e1", columnId: "done" }), t({ parentId: "e1", columnId: "review" }), t({ parentId: "e1" }), t({ parentId: "e2", columnId: "doing" })];
  assert.deepEqual(epicProgress(["e1", "e2", "e3"], tickets, cat), [
    { id: "e1", done: 1, inProgress: 1, toDo: 1, total: 3 },
    { id: "e2", done: 0, inProgress: 1, toDo: 0, total: 1 },
    { id: "e3", done: 0, inProgress: 0, toDo: 0, total: 0 },
  ]);
});

test("activityVerb reads as a sentence, with a fallback for new kinds", () => {
  assert.equal(activityVerb("COMMENTED"), "commented on");
  assert.equal(activityVerb("SOMETHING_NEW"), "something new");
});
