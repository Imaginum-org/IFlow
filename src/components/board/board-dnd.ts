/**
 * Pure Kanban drag-and-drop computations (no React, no dnd-kit), so they can be
 * unit-tested and called synchronously from event handlers.
 *
 * Why this exists: the board used to work these values out inside a React state
 * updater and read them right after `setState`. React may defer updaters to the
 * next render, so the target column was still undefined and the move was never
 * saved. Handlers now compute the result here first, then set state and persist.
 */

export interface DndTicket {
  id: string;
  columnId: string;
}

export interface DndColumn<T extends DndTicket = DndTicket> {
  id: string;
  tickets: T[];
}

/** Same contract as dnd-kit's arrayMove: returns a new array. */
export function arrayMove<T>(list: readonly T[], from: number, to: number): T[] {
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function columnOfTicket<C extends DndColumn>(columns: readonly C[], ticketId: string): C | undefined {
  return columns.find((col) => col.tickets.some((t) => t.id === ticketId));
}

/** `overId` is either a column id (dropped on an empty lane) or a ticket id. */
function columnForOver<C extends DndColumn>(columns: readonly C[], overId: string): C | undefined {
  return columns.find((col) => col.id === overId) ?? columnOfTicket(columns, overId);
}

/**
 * While dragging over another column: move the card into that column at the
 * hovered card's position (or at the end of the lane). Returns `null` when
 * nothing changes, so callers can skip a state update.
 */
export function moveAcrossColumns<T extends DndTicket, C extends DndColumn<T>>(
  columns: readonly C[],
  activeId: string,
  overId: string | null | undefined
): C[] | null {
  if (!overId || activeId === overId) return null;
  const from = columnOfTicket(columns, activeId);
  const to = columnForOver(columns, overId);
  if (!from || !to || from.id === to.id) return null;

  const activeIndex = from.tickets.findIndex((t) => t.id === activeId);
  if (activeIndex === -1) return null;
  const ticket = from.tickets[activeIndex];

  const toTickets = to.tickets.slice();
  const overIndex = toTickets.findIndex((t) => t.id === overId);
  toTickets.splice(overIndex >= 0 ? overIndex : toTickets.length, 0, { ...ticket, columnId: to.id });

  return columns.map((col) => {
    if (col.id === from.id) return { ...col, tickets: col.tickets.filter((t) => t.id !== activeId) };
    if (col.id === to.id) return { ...col, tickets: toTickets };
    return col;
  });
}

export interface DragEndResult<C> {
  /** Columns after the drop (the same array when nothing was reordered). */
  columns: C[];
  /** Where the card ended up — what the server must be told. */
  toColumnId: string;
  toOrder: number;
}

/**
 * On drop: reorder within the card's (current) column if it was dropped on
 * another card there, and report the card's final column and index.
 * Cross-column moves were already applied by `moveAcrossColumns` during the drag.
 * Returns `null` when there is nothing to persist (dropped outside, or card not found).
 */
export function computeDragEnd<T extends DndTicket, C extends DndColumn<T>>(
  columns: C[],
  activeId: string,
  overId: string | null | undefined
): DragEndResult<C> | null {
  if (!overId) return null;
  const activeCol = columnOfTicket(columns, activeId);
  if (!activeCol) return null;

  const overCol = columnForOver(columns, overId);
  if (overCol && overCol.id === activeCol.id && activeId !== overId) {
    const oldIndex = activeCol.tickets.findIndex((t) => t.id === activeId);
    const newIndex = activeCol.tickets.findIndex((t) => t.id === overId);
    if (oldIndex !== -1 && newIndex !== -1) {
      const next = columns.map((col) =>
        col.id === activeCol.id ? { ...col, tickets: arrayMove(col.tickets, oldIndex, newIndex) } : col
      );
      return { columns: next, toColumnId: activeCol.id, toOrder: newIndex };
    }
  }

  const order = activeCol.tickets.findIndex((t) => t.id === activeId);
  if (order === -1) return null;
  return { columns, toColumnId: activeCol.id, toOrder: order };
}

export interface BoardFilters {
  query: string;
  /** "all", "unassigned" or a user id. */
  assigneeId: string;
  /** "all" or a Priority value. */
  priority: string;
}

export interface FilterableTicket {
  title: string;
  description?: string | null;
  priority: string;
  assignee?: { id: string } | null;
  extraAssignees?: { user: { id: string } }[];
}

/** Board toolbar filters. Columns render (and make sortable) only the tickets that match. */
export function matchesBoardFilters(ticket: FilterableTicket, f: BoardFilters): boolean {
  const q = f.query.trim().toLowerCase();
  if (q && !ticket.title.toLowerCase().includes(q) && !(ticket.description ?? "").toLowerCase().includes(q)) return false;
  if (f.priority !== "all" && ticket.priority !== f.priority) return false;
  if (f.assigneeId === "all") return true;
  const ids = [ticket.assignee?.id, ...(ticket.extraAssignees ?? []).map((a) => a.user.id)].filter(Boolean);
  return f.assigneeId === "unassigned" ? ids.length === 0 : ids.includes(f.assigneeId);
}
