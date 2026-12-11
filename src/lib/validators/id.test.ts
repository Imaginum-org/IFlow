import { test } from "node:test";
import assert from "node:assert/strict";
import { isId } from "./index";

test("isId accepts cuids and rejects filter objects and junk", () => {
  assert.equal(isId("clxyz1234567890abcdefghij"), true);
  for (const bad of [{ not: "" }, { in: ["a"] }, ["x"], "", "../x", "a b", null, undefined, 42]) {
    assert.equal(isId(bad), false, JSON.stringify(bad));
  }
});
