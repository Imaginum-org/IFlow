import { test } from "node:test";
import assert from "node:assert/strict";
import { reserveLoginAttempt, LOGIN_FAILS_PER_ACCOUNT_AND_NETWORK } from "./login-limit";
import { rateLimit, undoRateLimit } from "./rate-limit";

// In-process counters only (read at call time): these tests must never reach a shared Redis.
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;

let n = 0;
const fresh = () => `user${++n}-${Date.now()}@example.com`;

test("parallel wrong guesses: only the limit gets through to the password check", async () => {
  const id = fresh();
  const results = await Promise.all(Array.from({ length: 30 }, () => reserveLoginAttempt(id, "203.0.113.1")));
  assert.equal(results.filter((r) => r.ok).length, LOGIN_FAILS_PER_ACCOUNT_AND_NETWORK);
  // Still blocked afterwards, and the refused attempts gave their slots back.
  assert.equal((await reserveLoginAttempt(id, "203.0.113.1")).ok, false);
});

test("successful sign-ins don't count", async () => {
  const id = fresh();
  for (let i = 0; i < 25; i++) {
    const a = await reserveLoginAttempt(id, "203.0.113.2");
    assert.ok(a.ok, `attempt ${i}`);
    await a.release();
  }
});

test("a blocked network doesn't use up the account's other networks", async () => {
  const id = fresh();
  for (let i = 0; i < 40; i++) await reserveLoginAttempt(id, "203.0.113.3");
  assert.equal((await reserveLoginAttempt(id, "203.0.113.4")).ok, true);
});

test("undoRateLimit gives back one slot and never goes below zero", async () => {
  const key = `test:undo:${fresh()}`;
  await undoRateLimit(key); // nothing counted: no-op
  assert.equal((await rateLimit(key, 1, 60_000)).ok, true);
  assert.equal((await rateLimit(key, 1, 60_000)).ok, false);
  await undoRateLimit(key);
  await undoRateLimit(key);
  await undoRateLimit(key); // count is 0 now, stays 0
  assert.equal((await rateLimit(key, 1, 60_000)).ok, true);
  assert.equal((await rateLimit(key, 1, 60_000)).ok, false);
});
