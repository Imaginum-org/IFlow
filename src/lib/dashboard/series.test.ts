import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketDays, countByDay, dayLabels, dayStartUtc, lastNDays, shiftYmd, sumIntoBuckets, topNWithOther } from "./series";

const IST = "Asia/Kolkata";

test("shiftYmd crosses months and years", () => {
  assert.equal(shiftYmd("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftYmd("2026-03-01", -1), "2026-02-28");
});

test("lastNDays ends on today in the company zone", () => {
  const now = new Date("2026-12-09T20:00:00Z"); // already 10 Dec in India
  assert.deepEqual(lastNDays(now, IST, 3), ["2026-12-08", "2026-12-09", "2026-12-10"]);
  assert.deepEqual(lastNDays(now, "America/New_York", 2), ["2026-12-08", "2026-12-09"]);
});

test("dayStartUtc is local midnight", () => {
  assert.equal(dayStartUtc("2026-12-10", IST).toISOString(), "2026-12-09T18:30:00.000Z");
});

test("countByDay buckets by the company's calendar day, by the given timestamps only", () => {
  const days = ["2026-12-09", "2026-12-10"];
  const counts = countByDay(
    [new Date("2026-12-09T17:00:00Z"), new Date("2026-12-09T19:00:00Z"), null, new Date("2026-11-01T00:00:00Z")],
    days,
    IST,
  );
  assert.deepEqual(counts, [1, 1]); // 22:30 on the 9th, 00:30 on the 10th; null and out-of-range ignored
});

test("buckets of 7 days and their sums", () => {
  const days = Array.from({ length: 28 }, (_, i) => shiftYmd("2026-11-12", i));
  const b = bucketDays(days, 7);
  assert.equal(b.length, 4);
  assert.equal(b[1].key, "2026-11-19");
  const daily = days.map((_, i) => (i < 7 ? 1 : 2));
  assert.deepEqual(sumIntoBuckets(daily, b), [7, 14, 14, 14]);
});

test("labels", () => {
  assert.deepEqual(dayLabels("2026-12-09", "weekday"), { label: "Wed", fullLabel: "Wed, Dec 9" });
  assert.equal(dayLabels("2026-12-09", "date").label, "Dec 9");
});

test("top N plus Other", () => {
  const people = Array.from({ length: 10 }, (_, i) => ({ displayName: `p${i}`, total: i, values: [i, 0] }));
  const { top, other } = topNWithOther(people, 8);
  assert.deepEqual(top.map((p) => p.displayName), ["p9", "p8", "p7", "p6", "p5", "p4", "p3", "p2"]);
  assert.deepEqual(other, { values: [1, 0], total: 1, count: 2 });
  assert.equal(topNWithOther(people.slice(0, 3), 8).other, null);
});
