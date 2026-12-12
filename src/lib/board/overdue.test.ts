import { test } from "node:test";
import assert from "node:assert/strict";
import { isOverdue, pickSweepColumns, selectOverdueTickets, sweptToday, SWEEP_LIMIT, ymdInZone } from "./overdue";

const IST = "Asia/Kolkata";
const NY = "America/New_York";

test("ymdInZone uses the given zone and falls back to UTC for junk", () => {
  const d = new Date("2026-12-09T20:00:00Z"); // 10 Dec 01:30 in India, 9 Dec 15:00 in New York
  assert.equal(ymdInZone(d, IST), "2026-12-10");
  assert.equal(ymdInZone(d, NY), "2026-12-09");
  assert.equal(ymdInZone(d, "Not/AZone"), "2026-12-09");
});

test("due today is not overdue; due yesterday is", () => {
  const now = new Date("2026-12-09T06:00:00Z"); // 11:30 in India
  assert.equal(isOverdue(new Date("2026-12-09T06:30:00Z"), now, IST), false); // today, noon local
  assert.equal(isOverdue(new Date("2026-12-08T06:30:00Z"), now, IST), true);
  assert.equal(isOverdue(null, now, IST), false);
  assert.equal(isOverdue(new Date("nope"), now, IST), false);
});

test("the company's time zone decides the day boundary", () => {
  // 9 Dec 20:00 UTC is already 10 Dec in India but still 9 Dec in New York.
  const now = new Date("2026-12-09T20:00:00Z");
  const due = new Date("2026-12-09T12:00:00Z");
  assert.equal(isOverdue(due, now, IST), true);
  assert.equal(isOverdue(due, now, NY), false);
});

test("columns are picked by category, not name, left-most Backlog wins", () => {
  const cols = [
    { id: "c3", category: "IN_PROGRESS" as const, order: 2 },
    { id: "todoA", category: "TODO" as const, order: 1 },
    { id: "b2", category: "BACKLOG" as const, order: 5 },
    { id: "b1", category: "BACKLOG" as const, order: 0 },
    { id: "todoB", category: "TODO" as const, order: 3 },
  ];
  assert.deepEqual(pickSweepColumns(cols), { fromIds: ["todoA", "todoB"], to: "b1" });
});

test("no Backlog or no To-do column means nothing moves", () => {
  assert.deepEqual(pickSweepColumns([{ id: "t", category: "TODO", order: 0 }]), { fromIds: [], to: null });
  assert.deepEqual(pickSweepColumns([{ id: "b", category: "BACKLOG", order: 0 }]), { fromIds: [], to: null });
});

test("selects only overdue, unmanaged tickets in To-do columns, oldest first", () => {
  const now = new Date("2026-12-09T06:00:00Z");
  const t = (id: string, columnId: string, due: string | null, trackerManaged = false) => ({
    id,
    columnId,
    dueDate: due ? new Date(due) : null,
    trackerManaged,
  });
  const ids = selectOverdueTickets(
    [
      t("late2", "todo", "2026-12-07T06:30:00Z"),
      t("late1", "todo", "2026-12-01T06:30:00Z"),
      t("today", "todo", "2026-12-09T06:30:00Z"),
      t("nodue", "todo", null),
      t("tracker", "todo", "2026-12-01T06:30:00Z", true),
      t("inprog", "doing", "2026-12-01T06:30:00Z"),
    ],
    ["todo"],
    now,
    IST,
  );
  assert.deepEqual(ids, ["late1", "late2"]);
});

test("a sweep moves at most SWEEP_LIMIT tickets", () => {
  const now = new Date("2026-12-09T06:00:00Z");
  const many = Array.from({ length: SWEEP_LIMIT + 5 }, (_, i) => ({
    id: `t${i}`,
    columnId: "todo",
    dueDate: new Date(Date.UTC(2026, 0, 1) + i * 60_000),
    trackerManaged: false,
  }));
  assert.equal(selectOverdueTickets(many, ["todo"], now, IST).length, SWEEP_LIMIT);
});

test("the sweep runs once per company day", () => {
  const now = new Date("2026-12-12T20:00:00Z"); // 13 Dec 01:30 in Kolkata
  assert.equal(sweptToday(null, now, "UTC"), false);
  assert.equal(sweptToday(new Date("2026-12-12T01:00:00Z"), now, "UTC"), true);
  assert.equal(sweptToday(new Date("2026-12-11T23:59:00Z"), now, "UTC"), false);
  // Swept at 12 Dec 23:00 Kolkata time; it's now the 13th there, so it runs again.
  assert.equal(sweptToday(new Date("2026-12-12T17:30:00Z"), now, "Asia/Kolkata"), false);
  assert.equal(sweptToday(new Date("2026-12-12T19:00:00Z"), now, "Asia/Kolkata"), true);
});
