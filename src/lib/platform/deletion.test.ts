import { test } from "node:test";
import assert from "node:assert/strict";
import { confirmationMatches, daysLeft, deletionDate, deletionStage, DELETION_GRACE_DAYS } from "./deletion";

const now = new Date("2026-12-14T12:00:00Z");

test("deletion happens 30 days after it's scheduled", () => {
  assert.equal(DELETION_GRACE_DAYS, 30);
  assert.equal(deletionDate(now).toISOString(), "2027-01-13T12:00:00.000Z");
  assert.equal(daysLeft({ status: "CLOSED", deletionScheduledAt: deletionDate(now) }, now), 30);
});

test("stages: only a closed workspace past its date may be deleted", () => {
  const at = deletionDate(now);
  assert.equal(deletionStage({ status: "ACTIVE", deletionScheduledAt: null }, now), "none");
  assert.equal(deletionStage({ status: "CLOSED", deletionScheduledAt: at }, now), "scheduled");
  assert.equal(deletionStage({ status: "CLOSED", deletionScheduledAt: at }, at), "due");
  // Reopened by staff (status changed) = not deleted, whatever the date says.
  assert.equal(deletionStage({ status: "ACTIVE", deletionScheduledAt: at }, new Date(at.getTime() + 1)), "none");
});

test("the handle must be typed exactly", () => {
  assert.equal(confirmationMatches("acme", "acme"), true);
  assert.equal(confirmationMatches("acme", " acme "), true);
  assert.equal(confirmationMatches("acme", "Acme"), false);
  assert.equal(confirmationMatches("acme", ""), false);
  assert.equal(confirmationMatches("acme", null), false);
});
