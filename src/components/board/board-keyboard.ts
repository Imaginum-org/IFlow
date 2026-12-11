/**
 * Keyboard moves on the Kanban board (pure, unit tested in board-keyboard.test.ts).
 *
 * dnd-kit's stock sortableKeyboardCoordinates picks the geometrically closest
 * droppable in the arrow's direction. On a board that is wrong: ArrowRight could
 * land on the same column's lane, and ArrowDown from the last card jumped into
 * another column. Here the arrows mean what they say:
 *   - Up / Down step one position within the card's current column (never leave it);
 *   - Left / Right move the card to the adjacent column, at the same position,
 *     or at the end when that column is shorter.
 *
 * `columns` are in display order and hold only the ticket ids that are rendered
 * (filters hide the rest); the active card is in the column it currently sits in.
 * `overId` is dnd-kit's current `over` id: a ticket (the card will take that
 * ticket's position), the active card itself, a column id, or null.
 */

export type KeyboardDirection = "up" | "down" | "left" | "right";

export interface KeyboardColumn {
  id: string;
  ticketIds: readonly string[];
}

export type KeyboardMove =
  /** Stay in the column; aim dnd-kit's `over` at this ticket (possibly the active card itself). */
  | { kind: "within"; columnId: string; overId: string; index: number }
  /** Move into another column, before `beforeId`, or at the end when it is null. */
  | { kind: "across"; columnId: string; beforeId: string | null; index: number };

export const KEY_DIRECTIONS: Readonly<Record<string, KeyboardDirection>> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

/**
 * Where the dragged card would land right now, as an index in its current
 * column: the hovered ticket's position, or the card's own position when it is
 * over itself, its column, or nothing.
 */
export function virtualIndex(column: KeyboardColumn, activeId: string, overId: string | null | undefined): number {
  const overIndex = overId ? column.ticketIds.indexOf(overId) : -1;
  if (overIndex !== -1) return overIndex;
  const own = column.ticketIds.indexOf(activeId);
  return own === -1 ? Math.max(0, column.ticketIds.length - 1) : own;
}

/** The move an arrow key makes, or null when the card is already at that edge. */
export function keyboardMove(
  columns: readonly KeyboardColumn[],
  activeId: string,
  overId: string | null | undefined,
  direction: KeyboardDirection
): KeyboardMove | null {
  const colIndex = columns.findIndex((c) => c.ticketIds.includes(activeId));
  if (colIndex === -1) return null;
  const column = columns[colIndex];
  const at = virtualIndex(column, activeId, overId);

  if (direction === "up" || direction === "down") {
    const next = direction === "up" ? at - 1 : at + 1;
    if (next < 0 || next >= column.ticketIds.length) return null;
    return { kind: "within", columnId: column.id, overId: column.ticketIds[next], index: next };
  }

  const target = columns[direction === "left" ? colIndex - 1 : colIndex + 1];
  if (!target) return null;
  const ids = target.ticketIds.filter((id) => id !== activeId);
  const index = Math.min(at, ids.length);
  return { kind: "across", columnId: target.id, beforeId: index < ids.length ? ids[index] : null, index };
}
