import { test } from "node:test";
import assert from "node:assert/strict";
import { activeFilterCount, EMPTY_FILTERS, filterOrderBy, filterWhere, parseFilters, serializeFilters } from "./filters";

const NOW = new Date("2026-12-13T10:00:00Z");

test("parse keeps what it understands and drops the rest", () => {
  const f = parseFilters(new URLSearchParams("q=  login   bug &assignee=me,none,ck123,bad id!&status=todo,DONE,nope&type=bug,epic&priority=urgent&due=overdue&sort=priority&x=1"));
  assert.equal(f.q, "login bug");
  assert.deepEqual(f.assignee, ["me", "none", "ck123"]);
  assert.deepEqual(f.status, ["TODO", "DONE"]);
  assert.deepEqual(f.type, ["BUG", "EPIC"]);
  assert.deepEqual(f.priority, ["URGENT"]);
  assert.equal(f.due, "overdue");
  assert.equal(f.sort, "priority");
  assert.equal(f.dir, "desc");
  assert.deepEqual(parseFilters({}), EMPTY_FILTERS);
  assert.equal(parseFilters({ q: "x".repeat(500) }).q.length, 100);
  assert.equal(parseFilters({ sort: "drop table", dir: "sideways" }).sort, "updated");
});

test("serialize is stable, leaves out defaults and round-trips", () => {
  assert.equal(serializeFilters(EMPTY_FILTERS), "");
  const f = parseFilters(new URLSearchParams("status=IN_PROGRESS,TODO&assignee=me&sort=due"));
  const s = serializeFilters(f);
  assert.equal(s, "assignee=me&status=IN_PROGRESS,TODO&sort=due");
  assert.deepEqual(parseFilters(new URLSearchParams(s)), f);
  assert.equal(serializeFilters(parseFilters({ sort: "updated", dir: "asc" })), "sort=updated&dir=asc");
  assert.equal(activeFilterCount(f), 2);
});

test("where: each filter narrows, values inside one widen", () => {
  assert.deepEqual(filterWhere(EMPTY_FILTERS, { viewerId: "u1", now: NOW }), {});
  const w = filterWhere(parseFilters({ assignee: "me,none", status: "TODO" }), { viewerId: "u1", now: NOW }) as { AND: unknown[] };
  assert.equal(w.AND.length, 2);
  const people = JSON.stringify(w.AND[0]);
  assert.ok(people.includes('"u1"') && people.includes('"assigneeId":null'), people);
  const key = JSON.stringify(filterWhere(parseFilters({ q: "dev-42" }), { viewerId: "u1", now: NOW }));
  assert.ok(key.includes('"number":42') && key.includes('"key":"DEV"') && key.includes("previousKeys"), key);
  const overdue = JSON.stringify(filterWhere(parseFilters({ due: "overdue" }), { viewerId: "u1", now: NOW }));
  assert.ok(overdue.includes('"not":"DONE"'), overdue);
});

test("every sort ends with a tie-breaker", () => {
  for (const sort of ["updated", "created", "priority", "due", "rank", "points"] as const) {
    const o = filterOrderBy({ sort, dir: "asc" });
    assert.ok(JSON.stringify(o[o.length - 1]).includes("id"), sort);
  }
});
