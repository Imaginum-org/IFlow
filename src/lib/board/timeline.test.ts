import test from "node:test";
import assert from "node:assert/strict";
import { barOf, chartRange, coverOf, dayAt, dayIndex, dragSpan, monthsIn } from "./timeline";

const origin = new Date(2026, 11, 1); // 1 Dec 2026, local

test("days count from the chart's first day", () => {
  assert.equal(dayIndex(new Date(2026, 11, 1, 23, 59), origin), 0);
  assert.equal(dayIndex(new Date(2026, 11, 18, 12), origin), 17);
  assert.equal(dayAt(origin, 17).getDate(), 18);
  assert.equal(dayAt(origin, 17).getHours(), 12);
});

test("a bar runs from start to due; one date makes a one-day bar", () => {
  assert.deepEqual(barOf({ startDate: new Date(2026, 11, 3, 12), dueDate: new Date(2026, 11, 10, 12) }, origin), { start: 2, end: 9 });
  assert.deepEqual(barOf({ startDate: null, dueDate: new Date(2026, 11, 10, 12) }, origin), { start: 9, end: 9 });
  assert.deepEqual(barOf({ startDate: new Date(2026, 11, 10), dueDate: new Date(2026, 11, 3) }, origin), { start: 2, end: 9 });
  assert.equal(barOf({ startDate: null, dueDate: null }, origin), null);
});

test("an epic without dates covers its issues", () => {
  assert.deepEqual(coverOf([{ start: 4, end: 6 }, null, { start: 1, end: 3 }]), { start: 1, end: 6 });
  assert.equal(coverOf([null]), null);
});

test("the chart spans whole months around the dates, four at least", () => {
  const { origin: o, days } = chartRange([new Date(2027, 1, 10)], new Date(2026, 11, 18));
  assert.equal(o.getMonth(), 10); // November 2026
  assert.equal(dayIndex(new Date(2027, 3, 1), o), days); // up to 1 April 2027
  const short = chartRange([], new Date(2026, 11, 18));
  assert.ok(short.days >= 119);
});

test("dragging moves a bar or stretches one end", () => {
  assert.deepEqual(dragSpan({ start: 2, end: 5 }, "move", 3), { start: 5, end: 8 });
  assert.deepEqual(dragSpan({ start: 2, end: 5 }, "start", 10), { start: 5, end: 5 });
  assert.deepEqual(dragSpan({ start: 2, end: 5 }, "end", -1), { start: 2, end: 4 });
});

test("months for the header", () => {
  const m = monthsIn(origin, 62);
  assert.deepEqual(m.map((x) => [x.start, x.length]), [[0, 31], [31, 31]]);
  assert.match(m[0]!.label, /Dec/);
});
