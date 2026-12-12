import { test } from "node:test";
import assert from "node:assert/strict";
import { isValidBoardKey, issueKey, normalizeBoardKey, parseIssueKey, suggestBoardKey, uniqueBoardKey } from "./keys";

test("suggestBoardKey: one word → first three letters, several → initials", () => {
  assert.equal(suggestBoardKey("Engineering"), "ENG");
  assert.equal(suggestBoardKey("Dev Board"), "DEV");
  assert.equal(suggestBoardKey("Design Board"), "DES");
  assert.equal(suggestBoardKey("Website relaunch"), "WR");
  assert.equal(suggestBoardKey("Mobile app team board"), "MAT");
  assert.equal(suggestBoardKey("one two three four five"), "OTTF");
  assert.equal(suggestBoardKey("Board"), "BOA");
});

test("suggestBoardKey: odd names still give a valid key", () => {
  assert.equal(suggestBoardKey("  q3-launch!! "), "QL");
  assert.equal(suggestBoardKey("2024 plan"), "PLA"); // "2P" loses its leading digit, falls back to letters
  assert.equal(suggestBoardKey("3D"), "BRD");
  assert.equal(suggestBoardKey(""), "BRD");
  assert.equal(suggestBoardKey("Équipe"), "QUI"); // non-ASCII letters are dropped, as in SQL
  for (const name of ["Engineering", "Dev Board", "  q3-launch!! ", "2024 plan", "3D", "", "Équipe", "x"]) {
    assert.ok(isValidBoardKey(suggestBoardKey(name)), name);
  }
});

test("uniqueBoardKey adds a number when the key is taken", () => {
  assert.equal(uniqueBoardKey("DEV", new Set()), "DEV");
  assert.equal(uniqueBoardKey("DEV", new Set(["DEV"])), "DEV2");
  assert.equal(uniqueBoardKey("DEV", new Set(["DEV", "DEV2", "DEV3"])), "DEV4");
  assert.equal(uniqueBoardKey("ABCDEFGHIJ", new Set(["ABCDEFGHIJ"])), "ABCDEFGHI2");
});

test("keys: validate, normalise, format and parse", () => {
  assert.ok(isValidBoardKey("DEV"));
  assert.ok(isValidBoardKey("A1"));
  assert.ok(!isValidBoardKey("D"));
  assert.ok(!isValidBoardKey("1AB"));
  assert.ok(!isValidBoardKey("dev"));
  assert.ok(!isValidBoardKey("ABCDEFGHIJK"));
  assert.equal(normalizeBoardKey(" we-b 2 "), "WEB2");
  assert.equal(issueKey("DEV", 42), "DEV-42");
  assert.deepEqual(parseIssueKey("dev-42"), { boardKey: "DEV", number: 42 });
  assert.deepEqual(parseIssueKey(" WEB2-7 "), { boardKey: "WEB2", number: 7 });
  assert.equal(parseIssueKey("DEV-0"), null);
  assert.equal(parseIssueKey("DEV42"), null);
  assert.equal(parseIssueKey("1DEV-4"), null);
  assert.equal(parseIssueKey("DEV-4-2"), null);
});
