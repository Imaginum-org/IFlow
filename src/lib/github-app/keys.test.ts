import { test } from "node:test";
import assert from "node:assert/strict";
import { branchNameFor, keysInBranch, keysInText, keysOfPullRequest, parseSmartCommits, transitionColumn } from "./keys";

test("keys in titles and commit messages must be in capitals", () => {
  assert.deepEqual(keysInText("DEV-42 Fix login (see WEB-7, DEV-42)"), ["DEV-42", "WEB-7"]);
  assert.deepEqual(keysInText("upgrade to utf-8 and sha-256"), []);
  assert.deepEqual(keysInText("[DEV-1] and (OPS2-30)"), ["DEV-1", "OPS2-30"]);
  // Not part of a longer word or number; no zero issue numbers.
  assert.deepEqual(keysInText("ABCDEFGHIJK-1 DEV-0 DEV-12345678 x2DEV-3"), []);
  assert.deepEqual(keysInText("DEV-007"), []);
  assert.deepEqual(keysInText(null), []);
});

test("branch names may be lower case", () => {
  assert.deepEqual(keysInBranch("dev-42-fix-login"), ["DEV-42"]);
  assert.deepEqual(keysInBranch("feature/DEV-42_web-7"), ["DEV-42", "WEB-7"]);
  assert.deepEqual(keysOfPullRequest("Fix login", "dev-42-fix"), ["DEV-42"]);
  assert.deepEqual(keysOfPullRequest("DEV-1: thing", "dev-1-thing"), ["DEV-1"]);
});

test("branch names for an issue", () => {
  assert.equal(branchNameFor("DEV-42", "Fix the login redirect!"), "DEV-42-fix-the-login-redirect");
  assert.equal(branchNameFor("DEV-42", "  ***  "), "DEV-42");
  assert.ok(branchNameFor("DEV-42", "a".repeat(100)).length <= "DEV-42-".length + 40);
  assert.equal(branchNameFor("DEV-1", "Café crème"), "DEV-1-cafe-creme");
});

test("smart commits: comments and transitions", () => {
  assert.deepEqual(parseSmartCommits("DEV-42 #comment Fixed the redirect"), [{ kind: "comment", keys: ["DEV-42"], text: "Fixed the redirect" }]);
  assert.deepEqual(parseSmartCommits("Fix login\n\nDEV-42 WEB-7 #done"), [{ kind: "transition", keys: ["DEV-42", "WEB-7"], category: "DONE", columnName: "done" }]);
  assert.deepEqual(parseSmartCommits("DEV-42 #comment looks good #in-progress"), [
    { kind: "comment", keys: ["DEV-42"], text: "looks good" },
    { kind: "transition", keys: ["DEV-42"], category: "IN_PROGRESS", columnName: "in-progress" },
  ]);
  assert.deepEqual(parseSmartCommits("DEV-42 #time 2h #qa"), [{ kind: "transition", keys: ["DEV-42"], category: null, columnName: "qa" }]);
  // A hash with no key before it, an empty comment, a channel name in prose: nothing.
  assert.deepEqual(parseSmartCommits("#done without a key"), []);
  assert.deepEqual(parseSmartCommits("DEV-42 #comment"), []);
  assert.deepEqual(parseSmartCommits("dev-42 #done"), []);
});

test("transition columns: a column name wins, then the kind of column", () => {
  const cols = [
    { id: "todo", name: "To do", order: 1, category: "TODO" as const },
    { id: "qa", name: "In QA", order: 3, category: "IN_REVIEW" as const },
    { id: "rev", name: "Review", order: 2, category: "IN_REVIEW" as const },
    { id: "done", name: "Shipped", order: 4, category: "DONE" as const },
  ];
  const t = (columnName: string, category: "DONE" | "IN_REVIEW" | null) => ({ kind: "transition" as const, keys: ["X-1"], columnName, category });
  assert.equal(transitionColumn(cols, t("done", "DONE"))?.id, "done");
  assert.equal(transitionColumn(cols, t("in-qa", null))?.id, "qa");
  assert.equal(transitionColumn(cols, t("review", "IN_REVIEW"))?.id, "rev");
  assert.equal(transitionColumn(cols, t("nothing", null)), null);
});
