import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeSearchQuery, SEARCH_MAX_LENGTH } from "./search";

test("too short or not a string gives null", () => {
  assert.equal(normalizeSearchQuery(""), null);
  assert.equal(normalizeSearchQuery(" a "), null);
  assert.equal(normalizeSearchQuery(undefined), null);
  assert.equal(normalizeSearchQuery({ contains: "x" }), null);
  assert.equal(normalizeSearchQuery(["ab"]), null);
});

test("trims and collapses whitespace and control characters", () => {
  assert.equal(normalizeSearchQuery("  login   page \n"), "login page");
  assert.equal(normalizeSearchQuery("a\u0000b"), "a b");
});

test("caps the length", () => {
  assert.equal(normalizeSearchQuery("x".repeat(500))!.length, SEARCH_MAX_LENGTH);
});
