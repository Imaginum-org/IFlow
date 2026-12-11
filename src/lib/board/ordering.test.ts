import { test } from "node:test";
import assert from "node:assert/strict";
import { byBoardOrder, isAfter, planInsert, type OrderedRef } from "./ordering";

/** Applies the same steps as moveTicket to an in-memory column and returns the ids in board order. */
function move(column: OrderedRef[], ticketId: string, position: number): string[] {
  const others = column.filter((t) => t.id !== ticketId).sort(byBoardOrder);
  const prev = position > 0 ? others[Math.min(position, others.length) - 1] ?? null : null;
  const next = others[position] ?? null;
  const plan = planInsert(prev, next);
  const after = plan.kind === "shift" ? plan.after : null;
  const rows = others.map((t) => (after && isAfter(t, after) ? { ...t, order: t.order + 2 } : t));
  rows.push({ id: ticketId, order: plan.order });
  return rows.sort(byBoardOrder).map((t) => t.id);
}

const ids = (n: number, prefix = "t") => Array.from({ length: n }, (_, i) => `${prefix}${String(i).padStart(3, "0")}`);

test("plans: ends, free slot, no room", () => {
  assert.deepEqual(planInsert(null, null), { kind: "place", order: 0 });
  assert.deepEqual(planInsert(null, { id: "a", order: 7 }), { kind: "place", order: 6 });
  assert.deepEqual(planInsert({ id: "a", order: 7 }, null), { kind: "place", order: 8 });
  assert.deepEqual(planInsert({ id: "a", order: 2 }, { id: "b", order: 9 }), { kind: "place", order: 3 });
  assert.equal(planInsert({ id: "a", order: 2 }, { id: "b", order: 3 }).kind, "shift");
  assert.equal(planInsert({ id: "a", order: 2 }, { id: "b", order: 2 }).kind, "shift");
});

test("paged Done column: dropping at every loaded position keeps unloaded tickets in place", () => {
  // 100 Done tickets with gappy, duplicated orders (as old boards have); the client loaded 30.
  const all = ids(100).map((id, i) => ({ id, order: Math.floor(i / 3) * 5 })); // triples share an order
  const sorted = [...all].sort(byBoardOrder).map((t) => t.id);
  const loaded = sorted.slice(0, 30);
  for (let pos = 0; pos <= loaded.length; pos++) {
    const result = move([...all, { id: "new", order: 999 }], "new", pos);
    // The new ticket sits exactly after the first `pos` tickets...
    assert.equal(result.indexOf("new"), pos, `position ${pos}`);
    // ...and every other ticket, loaded or not, keeps its relative order.
    assert.deepEqual(result.filter((id) => id !== "new"), sorted, `position ${pos}`);
  }
});

test("reordering inside a paged column moves only that ticket", () => {
  const all = ids(60).map((id, i) => ({ id, order: i % 2 === 0 ? i : i - 1 })); // pairs collide
  const sorted = [...all].sort(byBoardOrder).map((t) => t.id);
  const moving = sorted[5];
  for (const pos of [0, 1, 10, 29, 30]) {
    const result = move(all, moving, pos);
    assert.equal(result.indexOf(moving), pos);
    assert.deepEqual(result.filter((id) => id !== moving), sorted.filter((id) => id !== moving));
  }
});

test("no two tickets end up sharing an order around the inserted one", () => {
  const all = [{ id: "a", order: 1 }, { id: "b", order: 1 }, { id: "c", order: 2 }];
  const others = all;
  const plan = planInsert(others[0], others[1]);
  assert.equal(plan.kind, "shift");
  const shifted = others.map((t) => (plan.kind === "shift" && isAfter(t, plan.after) ? { ...t, order: t.order + 2 } : t));
  const orders = [...shifted.map((t) => t.order), plan.order];
  assert.deepEqual(orders, [1, 3, 4, 2]); // a=1, new=2, b=3, c=4: strictly increasing in board order
});
