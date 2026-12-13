import { test } from "node:test";
import assert from "node:assert/strict";
import { csvCell, csvFileName, toCsv } from "./csv";

test("cells are quoted when needed and formulas stay text", () => {
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell('say "hi", ok'), '"say ""hi"", ok"');
  assert.equal(csvCell("two\nlines"), '"two\nlines"');
  assert.equal(csvCell("=HYPERLINK(\"http://x\")"), `"'=HYPERLINK(""http://x"")"`);
  assert.equal(csvCell("+1"), "'+1");
  assert.equal(csvCell("-2"), "'-2");
  assert.equal(csvCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(csvCell(-2), "-2");
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(true), "Yes");
});

test("rows end with CRLF and the file name is safe", () => {
  assert.equal(toCsv(["Key", "Title"], [["DEV-1", "A, B"]]), 'Key,Title\r\nDEV-1,"A, B"\r\n');
  assert.equal(csvFileName("../DEV board?", new Date("2026-12-13T00:00:00Z")), "DEV-board-2026-12-13.csv");
  assert.equal(csvFileName("", new Date("2026-12-13T00:00:00Z")), "issues-2026-12-13.csv");
});
