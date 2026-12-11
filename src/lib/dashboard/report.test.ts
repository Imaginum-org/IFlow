import { test } from "node:test";
import assert from "node:assert/strict";
import { averageCycleDays, buildReport } from "./report";
import { bucketDays, shiftYmd } from "./series";

const IST = "Asia/Kolkata";
const person = (i: number) => ({ id: `u${i}`, displayName: `Person ${String(i).padStart(2, "0")}`, avatarColor: "#000" });

test("weekly buckets, team totals include unassigned work, credit by completedAt day", () => {
  const days = Array.from({ length: 14 }, (_, i) => shiftYmd("2026-11-26", i));
  const buckets = bucketDays(days, 7);
  const r = buildReport({
    buckets,
    timeZone: IST,
    intervalLabel: "Week",
    users: [person(1)],
    completed: [
      // 20:00 UTC on 2 Dec = 01:30 on 3 Dec in India → second bucket (3–9 Dec)
      { createdAt: new Date("2026-12-01T00:00:00Z"), completedAt: new Date("2026-12-02T20:00:00Z"), dueDate: null, assigneeId: "u1" },
      { createdAt: new Date("2026-11-20T00:00:00Z"), completedAt: new Date("2026-11-27T06:00:00Z"), dueDate: null, assigneeId: null },
    ],
    open: [],
  });
  assert.deepEqual(r.buckets.map((b) => b.label), ["Week 1", "Week 2"]);
  assert.deepEqual(r.team, [1, 1]);
  assert.deepEqual(r.people[0].values, [0, 1]);
});

test("top 8 plus Other, for velocity and workload", () => {
  const users = Array.from({ length: 11 }, (_, i) => person(i));
  const days = ["2026-12-09"];
  const completed = users.flatMap((u, i) =>
    Array.from({ length: i }, () => ({ createdAt: new Date("2026-12-01T00:00:00Z"), completedAt: new Date("2026-12-09T06:00:00Z"), dueDate: null, assigneeId: u.id })),
  );
  const open = users.flatMap((u, i) => Array.from({ length: i + 1 }, () => ({ assigneeId: u.id })));
  const r = buildReport({ buckets: bucketDays(days, 1), timeZone: IST, intervalLabel: "Day", users, completed, open });
  assert.equal(r.people.length, 8);
  assert.equal(r.people[0].id, "u10");
  assert.deepEqual(r.other, { values: [0 + 1 + 2], total: 3, count: 3 });
  assert.equal(r.workload.length, 8);
  assert.deepEqual(r.workloadOther, { open: 1 + 2 + 3, count: 3 });
  assert.equal(r.table.length, 11);
  assert.equal(r.buckets[0].label, "Wed");
});

test("on-time compares calendar days in the company zone; cycle time in days", () => {
  const r = buildReport({
    buckets: bucketDays(["2026-12-09"], 1),
    timeZone: IST,
    intervalLabel: "Day",
    users: [person(1)],
    completed: [
      // due 9 Dec (noon), finished 9 Dec 22:00 local → on time
      { createdAt: new Date("2026-12-07T16:30:00Z"), completedAt: new Date("2026-12-09T16:30:00Z"), dueDate: new Date("2026-12-09T06:30:00Z"), assigneeId: "u1" },
      // due 8 Dec, finished 9 Dec → late
      { createdAt: new Date("2026-12-08T16:30:00Z"), completedAt: new Date("2026-12-09T04:30:00Z"), dueDate: new Date("2026-12-08T06:30:00Z"), assigneeId: "u1" },
    ],
    open: [{ assigneeId: "u1" }],
  });
  assert.deepEqual(
    { completed: r.table[0].completed, open: r.table[0].open, onTimeRate: r.table[0].onTimeRate, avgCycleDays: r.table[0].avgCycleDays },
    { completed: 2, open: 1, onTimeRate: 50, avgCycleDays: 1.3 },
  );
  assert.equal(r.teamOnTimeRate, 50);
});

test("average cycle time skips negative durations (completedAt before createdAt)", () => {
  const d = (s: string) => new Date(s);
  assert.equal(averageCycleDays([]), null);
  assert.equal(averageCycleDays([{ createdAt: d("2026-12-01T00:00:00Z"), completedAt: null }]), null);
  // Seed-style bad row only: nothing usable → no average, not -5 or 0.
  assert.equal(averageCycleDays([{ createdAt: d("2026-12-06T00:00:00Z"), completedAt: d("2026-12-01T00:00:00Z") }]), null);
  // The bad row is left out: the average is the 2-day ticket alone, not (0 + 2) / 2.
  assert.equal(
    averageCycleDays([
      { createdAt: d("2026-12-06T00:00:00Z"), completedAt: d("2026-12-01T00:00:00Z") },
      { createdAt: d("2026-12-01T00:00:00Z"), completedAt: d("2026-12-03T00:00:00Z") },
    ]),
    2,
  );
  // Finished the instant it was created counts as 0 days.
  assert.equal(averageCycleDays([{ createdAt: d("2026-12-01T00:00:00Z"), completedAt: d("2026-12-01T00:00:00Z") }]), 0);
});

test("buildReport's per-person cycle time skips negative durations too", () => {
  const r = buildReport({
    buckets: bucketDays(["2026-12-09"], 1),
    timeZone: IST,
    intervalLabel: "Day",
    users: [person(1)],
    completed: [
      { createdAt: new Date("2026-12-09T00:00:00Z"), completedAt: new Date("2026-12-04T00:00:00Z"), dueDate: null, assigneeId: "u1" },
      { createdAt: new Date("2026-12-06T00:00:00Z"), completedAt: new Date("2026-12-09T00:00:00Z"), dueDate: null, assigneeId: "u1" },
    ],
    open: [],
  });
  assert.equal(r.table[0].completed, 2);
  assert.equal(r.table[0].avgCycleDays, 3);
});
