import { test } from "node:test";
import assert from "node:assert/strict";
import { healthTokenMatches } from "./health";

const secret = "a-long-health-token-1234";

test("only the exact token matches", () => {
  assert.equal(healthTokenMatches(secret, secret), true);
  assert.equal(healthTokenMatches(`${secret}x`, secret), false);
  assert.equal(healthTokenMatches(secret.slice(0, -1), secret), false);
  assert.equal(healthTokenMatches("", secret), false);
  assert.equal(healthTokenMatches(null, secret), false);
  assert.equal(healthTokenMatches(undefined, secret), false);
  assert.equal(healthTokenMatches("x".repeat(2000), secret), false);
});

test("an unset or short HEALTH_TOKEN never matches", () => {
  assert.equal(healthTokenMatches("", undefined), false);
  assert.equal(healthTokenMatches("anything", undefined), false);
  assert.equal(healthTokenMatches("", ""), false);
  assert.equal(healthTokenMatches("short", "short"), false);
});
