/**
 * Opaque keyset cursor for paging a column's tickets in board order
 * (order asc, id asc). Pure, unit tested in ./cursor.test.ts.
 */
export const DONE_PAGE_SIZE = 30;

export type TicketCursor = { order: number; id: string };

export function encodeCursor(c: TicketCursor): string {
  return `${c.order}.${c.id}`;
}

/** null for anything that isn't a cursor this module produced. */
export function decodeCursor(value: unknown): TicketCursor | null {
  if (typeof value !== "string" || value.length > 80) return null;
  const m = /^(-?\d{1,9})\.([a-z0-9]{20,40})$/i.exec(value);
  if (!m) return null;
  return { order: Number(m[1]), id: m[2] };
}

/** Prisma `where` for tickets strictly after `c` in board order. */
export function afterCursorWhere(c: TicketCursor) {
  return { OR: [{ order: { gt: c.order } }, { order: c.order, id: { gt: c.id } }] };
}

/** Splits a page fetched with take = size + 1 into the page and the next cursor. */
export function pageOf<T extends { order: number; id: string }>(rows: T[], size: number): { items: T[]; nextCursor: string | null } {
  if (rows.length <= size) return { items: rows, nextCursor: null };
  const items = rows.slice(0, size);
  const last = items[items.length - 1];
  return { items, nextCursor: encodeCursor({ order: last.order, id: last.id }) };
}

/**
 * Keyset cursor for newest-first lists (createdAt desc, id desc), e.g. a
 * ticket's comments and activity: points at the oldest row already shown.
 */
export type TimeCursor = { at: Date; id: string };

export function encodeTimeCursor(c: { createdAt: Date; id: string }): string {
  return `${c.createdAt.getTime()}.${c.id}`;
}

/** null for anything that isn't a time cursor this module produced. */
export function decodeTimeCursor(value: unknown): TimeCursor | null {
  if (typeof value !== "string" || value.length > 80) return null;
  const m = /^(\d{1,15})\.([a-z0-9]{20,40})$/i.exec(value);
  if (!m) return null;
  const at = new Date(Number(m[1]));
  if (Number.isNaN(at.getTime())) return null;
  return { at, id: m[2] };
}

/** Prisma `where` for rows strictly older than `c` in (createdAt desc, id desc) order. */
export function beforeTimeCursorWhere(c: TimeCursor) {
  return { OR: [{ createdAt: { lt: c.at } }, { createdAt: c.at, id: { lt: c.id } }] };
}

/**
 * Splits a newest-first page fetched with take = size + 1 into the page
 * (newest-first) and the cursor for the next older page.
 */
export function olderPageOf<T extends { createdAt: Date; id: string }>(rows: T[], size: number): { items: T[]; nextCursor: string | null } {
  if (rows.length <= size) return { items: rows, nextCursor: null };
  const items = rows.slice(0, size);
  return { items, nextCursor: encodeTimeCursor(items[items.length - 1]) };
}
