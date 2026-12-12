import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_COLUMNS, defaultCreateColumn, guessColumnCategory } from "./columns";

const col = (id: string, order: number, category: (typeof DEFAULT_COLUMNS)[number]["category"]) => ({ id, order, category });

test("new issues go to the first To-do column, by order", () => {
  assert.equal(defaultCreateColumn([col("b", 0, "BACKLOG"), col("t2", 3, "TODO"), col("t1", 1, "TODO"), col("d", 4, "DONE")])?.id, "t1");
});

test("no To-do column: Backlog, then anything not Done, then the first column", () => {
  assert.equal(defaultCreateColumn([col("p", 0, "IN_PROGRESS"), col("b", 1, "BACKLOG")])?.id, "b");
  assert.equal(defaultCreateColumn([col("d", 0, "DONE"), col("r", 1, "IN_REVIEW")])?.id, "r");
  assert.equal(defaultCreateColumn([col("d2", 2, "DONE"), col("d1", 1, "DONE")])?.id, "d1");
  assert.equal(defaultCreateColumn([]), null);
});

test("the standard columns have one of each category, Done last", () => {
  assert.deepEqual(DEFAULT_COLUMNS.map((c) => c.category), ["BACKLOG", "TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]);
  assert.equal(defaultCreateColumn(DEFAULT_COLUMNS.map((c, i) => ({ ...c, id: String(i) })))?.name, "To Do");
  assert.equal(guessColumnCategory("Shipped"), "DONE");
});
