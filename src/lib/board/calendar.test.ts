import test from "node:test";
import assert from "node:assert/strict";
import { monthGrid, monthKey, parseMonth, shiftMonth, ymdIn } from "./calendar";

test("parseMonth accepts YYYY-MM only, in range", () => {
  assert.deepEqual(parseMonth("2026-12"), { year: 2026, month: 12 });
  assert.equal(parseMonth("2026-13"), null);
  assert.equal(parseMonth("26-1"), null);
  assert.equal(parseMonth(undefined), null);
  assert.equal(monthKey(2027, 3), "2027-03");
});

test("shiftMonth crosses years both ways", () => {
  assert.deepEqual(shiftMonth(2026, 12, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth(2027, 1, -1), { year: 2026, month: 12 });
});

test("monthGrid draws whole weeks starting on Sunday", () => {
  const dec = monthGrid(2026, 12); // 1 Dec 2026 is a Tuesday
  assert.equal(dec.length % 7, 0);
  assert.equal(dec[0]!.ymd, "2026-11-29");
  assert.equal(dec[2]!.ymd, "2026-12-01");
  assert.equal(dec[2]!.inMonth, true);
  assert.equal(dec[0]!.inMonth, false);
  assert.equal(dec.filter((d) => d.inMonth).length, 31);
});

test("ymdIn uses the given time zone", () => {
  const late = new Date("2026-12-24T20:00:00Z");
  assert.equal(ymdIn(late, "UTC"), "2026-12-24");
  assert.equal(ymdIn(late, "Asia/Kolkata"), "2026-12-25");
});
