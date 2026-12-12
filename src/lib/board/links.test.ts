import { test } from "node:test";
import assert from "node:assert/strict";
import { linkFromSide, storedLink } from "./links";

test("each kind is stored once and reads back from both ends", () => {
  const cases = [
    ["BLOCKS", "BLOCKED_BY"],
    ["BLOCKED_BY", "BLOCKS"],
    ["DUPLICATES", "DUPLICATED_BY"],
    ["DUPLICATED_BY", "DUPLICATES"],
    ["RELATES", "RELATES"],
  ] as const;
  for (const [kind, otherSide] of cases) {
    const row = storedLink(kind, "a", "b");
    assert.deepEqual(linkFromSide(row, "a"), { kind, otherId: "b" }, kind);
    assert.deepEqual(linkFromSide(row, "b"), { kind: otherSide, otherId: "a" }, kind);
  }
});

test("'A blocks B' and 'B is blocked by A' are the same row", () => {
  assert.deepEqual(storedLink("BLOCKS", "a", "b"), storedLink("BLOCKED_BY", "b", "a"));
  assert.deepEqual(storedLink("DUPLICATES", "x", "y"), storedLink("DUPLICATED_BY", "y", "x"));
});

test("RELATES is stored with the smaller id first, whichever side adds it", () => {
  assert.deepEqual(storedLink("RELATES", "z", "a"), { type: "RELATES", fromId: "a", toId: "z" });
  assert.deepEqual(storedLink("RELATES", "a", "z"), storedLink("RELATES", "z", "a"));
});
