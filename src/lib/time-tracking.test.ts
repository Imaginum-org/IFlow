import test from "node:test";
import assert from "node:assert/strict";
import { formatDuration, parseDuration, timeTracking, MAX_MINUTES } from "./time-tracking";

test("parseDuration reads Jira notation", () => {
  assert.equal(parseDuration("2h 30m"), 150);
  assert.equal(parseDuration("1d"), 480);
  assert.equal(parseDuration("1w 1d"), 2400 + 480);
  assert.equal(parseDuration("1.5h"), 90);
  assert.equal(parseDuration("45"), 45);
  assert.equal(parseDuration(" 3H "), 180);
  assert.equal(parseDuration("0m"), 0);
});

test("parseDuration refuses anything else", () => {
  assert.equal(parseDuration(""), null);
  assert.equal(parseDuration("soon"), null);
  assert.equal(parseDuration("2h foo"), null);
  assert.equal(parseDuration("2x"), null);
  assert.equal(parseDuration(String(MAX_MINUTES + 1)), null);
});

test("formatDuration writes the largest units first", () => {
  assert.equal(formatDuration(150), "2h 30m");
  assert.equal(formatDuration(480), "1d");
  assert.equal(formatDuration(2400 + 480 + 61), "1w 1d 1h 1m");
  assert.equal(formatDuration(0), "0m");
});

test("timeTracking works out what's left", () => {
  assert.deepEqual(timeTracking({ estimate: 240, remaining: null, spent: 60 }), { spent: 60, remaining: 180, estimate: 240, spentPct: 25, over: false });
  const over = timeTracking({ estimate: 60, remaining: 0, spent: 120 });
  assert.equal(over.over, true);
  assert.equal(over.spentPct, 100);
  assert.equal(timeTracking({ estimate: null, remaining: null, spent: 0 }).remaining, null);
});
