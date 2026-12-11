import { test } from "node:test";
import assert from "node:assert/strict";
import { afterCursorWhere, beforeTimeCursorWhere, decodeCursor, decodeTimeCursor, encodeCursor, encodeTimeCursor, olderPageOf, pageOf } from "./cursor";

const id = "ckx1y2z3a0000abcdefghijk";

test("cursor round-trips", () => {
  assert.deepEqual(decodeCursor(encodeCursor({ order: 42, id })), { order: 42, id });
  assert.deepEqual(decodeCursor(encodeCursor({ order: -1, id })), { order: -1, id });
});

test("junk cursors are rejected", () => {
  for (const bad of [null, 5, "", "1", `x.${id}`, `1.${id}; drop`, `1.short`, { order: 1, id }, "9".repeat(100)]) {
    assert.equal(decodeCursor(bad), null, String(bad));
  }
});

test("after-cursor where covers ties on order", () => {
  assert.deepEqual(afterCursorWhere({ order: 3, id }), { OR: [{ order: { gt: 3 } }, { order: 3, id: { gt: id } }] });
});

test("pageOf uses the extra row only to know there is more", () => {
  const rows = [1, 2, 3].map((n) => ({ order: n, id: `${id.slice(0, -1)}${n}` }));
  assert.deepEqual(pageOf(rows, 3), { items: rows, nextCursor: null });
  const p = pageOf(rows, 2);
  assert.equal(p.items.length, 2);
  assert.deepEqual(decodeCursor(p.nextCursor), { order: 2, id: rows[1].id });
});

test("time cursor round-trips and rejects junk", () => {
  const at = new Date("2026-12-01T10:20:30.456Z");
  assert.deepEqual(decodeTimeCursor(encodeTimeCursor({ createdAt: at, id })), { at, id });
  for (const bad of [null, 5, "", "1", `x.${id}`, `-1.${id}`, `1.${id}; drop`, `1.short`, "9".repeat(100), `${"9".repeat(16)}.${id}`]) {
    assert.equal(decodeTimeCursor(bad), null, String(bad));
  }
});

test("before-time-cursor where covers ties on createdAt", () => {
  const at = new Date(1000);
  assert.deepEqual(beforeTimeCursorWhere({ at, id }), { OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: id } }] });
});

test("olderPageOf gives a cursor only when there is more", () => {
  const rows = [3, 2, 1].map((n) => ({ id: `${id}${n}`, createdAt: new Date(n * 1000) }));
  assert.deepEqual(olderPageOf(rows, 3), { items: rows, nextCursor: null });
  const page = olderPageOf(rows, 2);
  assert.deepEqual(page.items, rows.slice(0, 2));
  assert.equal(page.nextCursor, `2000.${id}2`);
});
