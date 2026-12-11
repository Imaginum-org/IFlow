/**
 * Done-column paging on the client (BE-13). Pure, so it is unit tested.
 *
 * The server sends the first page of each Done column; "Show more" appends later
 * pages. A board refresh (polling, router.refresh) sends only the first page again,
 * so the pages a person already opened are kept and merged back in.
 */

export interface LoadedPages<T> {
  /** Tickets appended after the server's first page, in board order. */
  tickets: T[];
  nextCursor: string | null;
}

type PagedColumn<T> = { id: string; tickets: T[]; nextCursor?: string | null };

/**
 * Appends previously loaded pages to fresh columns. A loaded ticket is dropped when
 * the fresh data already has it anywhere (it moved, or now fits the first page).
 */
export function mergeLoadedPages<T extends { id: string }, C extends PagedColumn<T>>(
  columns: C[],
  loaded: Record<string, LoadedPages<T>>
): C[] {
  if (Object.keys(loaded).length === 0) return columns;
  const present = new Set<string>();
  for (const c of columns) for (const t of c.tickets) present.add(t.id);
  return columns.map((c) => {
    const pages = loaded[c.id];
    // Nothing loaded, or the column now fits on its first page: use the fresh data.
    if (!pages || c.nextCursor === null || c.nextCursor === undefined) return c;
    const extra = pages.tickets.filter((t) => !present.has(t.id));
    return { ...c, tickets: [...c.tickets, ...extra], nextCursor: pages.nextCursor };
  });
}

/** Appends one fetched page to a column, skipping tickets already on the board. */
export function appendPage<T extends { id: string }, C extends PagedColumn<T>>(
  columns: C[],
  columnId: string,
  page: { tickets: T[]; nextCursor: string | null }
): C[] {
  const present = new Set<string>();
  for (const c of columns) for (const t of c.tickets) present.add(t.id);
  const fresh = page.tickets.filter((t) => !present.has(t.id));
  return columns.map((c) => (c.id === columnId ? { ...c, tickets: [...c.tickets, ...fresh], nextCursor: page.nextCursor } : c));
}

/**
 * Keeps each column's total right after a local move: the number of tickets not yet
 * loaded doesn't change when a loaded card moves, so total = loaded + not loaded.
 */
export function carryCounts<T, C extends { id: string; tickets: T[]; ticketCount?: number }>(prev: C[], next: C[]): C[] {
  const hidden = new Map(prev.map((c) => [c.id, Math.max(0, (c.ticketCount ?? c.tickets.length) - c.tickets.length)]));
  return next.map((c) => {
    if (c.ticketCount === undefined) return c;
    const count = c.tickets.length + (hidden.get(c.id) ?? 0);
    return count === c.ticketCount ? c : { ...c, ticketCount: count };
  });
}
