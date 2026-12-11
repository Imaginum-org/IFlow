/**
 * Where a moved ticket goes in its column (BE-13). `toOrder` from the client
 * is a POSITION: how many of the column's other tickets come before it, in
 * board order (order asc, id asc). It is never stored as-is. In a paged Done
 * column the client holds only the first page, but that page is a prefix of
 * board order, so position k means "after the first k tickets" for the whole
 * column too: loaded or not, every other ticket keeps its relative place.
 *
 * Pure, unit tested in ./ordering.test.ts. moveTicket applies the plan.
 */
export type OrderedRef = { id: string; order: number };

export type InsertPlan =
  /** Write `order`; nothing else changes. */
  | { kind: "place"; order: number }
  /** Add 2 to every ticket after `after` in board order, then write after.order + 1. */
  | { kind: "shift"; after: OrderedRef; order: number };

/**
 * `prev` / `next` are the tickets immediately before and after the target
 * position (the moved ticket excluded); either may be null at the ends.
 * Stored orders may have gaps and duplicates; the plan copes with both.
 */
export function planInsert(prev: OrderedRef | null, next: OrderedRef | null): InsertPlan {
  if (!prev && !next) return { kind: "place", order: 0 };
  if (!prev) return { kind: "place", order: next!.order - 1 }; // top: below the first, nothing moves
  if (!next) return { kind: "place", order: prev.order + 1 }; // end: after the last, nothing moves
  if (next.order - prev.order >= 2) return { kind: "place", order: prev.order + 1 }; // a free slot
  // No room (equal or adjacent orders): open a gap of 2 after `prev`. Shifting
  // everything after prev by the same amount keeps their relative order, and
  // prev.order + 1 is then strictly between prev and every shifted ticket.
  return { kind: "shift", after: prev, order: prev.order + 1 };
}

/** Is `t` after `ref` in board order (order asc, id asc)? */
export function isAfter(t: OrderedRef, ref: OrderedRef): boolean {
  return t.order > ref.order || (t.order === ref.order && t.id > ref.id);
}

/** Prisma `where` for tickets after `ref` in board order (the rows a "shift" plan moves). */
export function afterWhere(ref: OrderedRef) {
  return { OR: [{ order: { gt: ref.order } }, { order: ref.order, id: { gt: ref.id } }] };
}

/** Board order comparator. */
export function byBoardOrder(a: OrderedRef, b: OrderedRef): number {
  return a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
