import { test } from "node:test";
import assert from "node:assert/strict";
import { appendPage, carryCounts, mergeLoadedPages } from "./board-paging";

const t = (id: string) => ({ id });
const col = (id: string, ids: string[], nextCursor: string | null = null) => ({ id, tickets: ids.map(t), nextCursor });

test("appendPage adds a page to one column and updates its cursor", () => {
  const cols = [col("todo", ["a"]), col("done", ["d1", "d2"], "c1")];
  const next = appendPage(cols, "done", { tickets: [t("d3"), t("d4")], nextCursor: "c2" });
  assert.deepEqual(next[1].tickets.map((x) => x.id), ["d1", "d2", "d3", "d4"]);
  assert.equal(next[1].nextCursor, "c2");
  assert.equal(next[0], cols[0]);
});

test("appendPage skips tickets already on the board (moved while paging)", () => {
  const cols = [col("todo", ["d3"]), col("done", ["d1"], "c1")];
  const next = appendPage(cols, "done", { tickets: [t("d2"), t("d3")], nextCursor: null });
  assert.deepEqual(next[1].tickets.map((x) => x.id), ["d1", "d2"]);
  assert.equal(next[1].nextCursor, null);
});

test("mergeLoadedPages keeps opened pages across a refresh", () => {
  const fresh = [col("todo", ["a"]), col("done", ["d1", "d2"], "c1")];
  const merged = mergeLoadedPages(fresh, { done: { tickets: [t("d3"), t("d4")], nextCursor: "c2" } });
  assert.deepEqual(merged[1].tickets.map((x) => x.id), ["d1", "d2", "d3", "d4"]);
  assert.equal(merged[1].nextCursor, "c2");
});

test("mergeLoadedPages drops loaded tickets that moved or now fit the first page", () => {
  const fresh = [col("todo", ["d3"]), col("done", ["d1", "d2"], "c1")];
  const merged = mergeLoadedPages(fresh, { done: { tickets: [t("d3"), t("d4")], nextCursor: null } });
  assert.deepEqual(merged[1].tickets.map((x) => x.id), ["d1", "d2", "d4"]);
});

test("mergeLoadedPages uses fresh data when the column is no longer paged", () => {
  const fresh = [col("done", ["d1", "d2", "d3"], null)];
  const merged = mergeLoadedPages(fresh, { done: { tickets: [t("d4")], nextCursor: null } });
  assert.equal(merged[0], fresh[0]);
});

test("mergeLoadedPages with nothing loaded returns the same array", () => {
  const fresh = [col("done", ["d1"], "c1")];
  assert.equal(mergeLoadedPages(fresh, {}), fresh);
});

test("carryCounts moves a card's count with it and keeps unloaded tickets counted", () => {
  const prev = [
    { id: "todo", tickets: [t("a"), t("b")], ticketCount: 2 },
    { id: "done", tickets: [t("d1")], ticketCount: 40 },
  ];
  const next = [
    { id: "todo", tickets: [t("b")], ticketCount: 2 },
    { id: "done", tickets: [t("a"), t("d1")], ticketCount: 40 },
  ];
  const out = carryCounts(prev, next);
  assert.equal(out[0].ticketCount, 1);
  assert.equal(out[1].ticketCount, 41);
});
