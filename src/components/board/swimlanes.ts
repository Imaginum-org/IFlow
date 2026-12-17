/**
 * Swimlanes ("Group by" on the board, as in Jira): one row per assignee or per epic, each row
 * split into the board's columns. Pure helpers, so the rules are tested without a browser.
 */
import { epicIdOf } from "./board-dnd";

export type GroupBy = "assignee" | "epic";

export const UNASSIGNED = "unassigned";
export const NO_EPIC = "none";
const SEP = "::";

export interface LaneTicket {
  id: string;
  type: string;
  order: number;
  columnId: string;
  assignee?: { id: string } | null;
  parent?: { id: string; type: string } | null;
}

/** Which row a card sits in. */
export function laneKeyOf(ticket: LaneTicket, groupBy: GroupBy): string {
  if (groupBy === "assignee") return ticket.assignee?.id ?? UNASSIGNED;
  return epicIdOf(ticket) ?? NO_EPIC;
}

/** A cell is one column inside one row; its drop id carries both. */
export function cellId(laneKey: string, columnId: string): string {
  return `${laneKey}${SEP}${columnId}`;
}

export function parseCellId(id: string): { laneKey: string; columnId: string } | null {
  const i = id.lastIndexOf(SEP);
  if (i <= 0) return null;
  return { laneKey: id.slice(0, i), columnId: id.slice(i + SEP.length) };
}

export interface Lane {
  key: string;
  label: string;
  /** Rows the viewer can drop into from another row (an epic row can't take sub-tasks). */
  tickets: number;
}

/**
 * The rows to show, in Jira's order: for assignees, the viewer first, then everyone else by
 * name, then Unassigned; for epics, epics in board order, then issues without an epic.
 * Rows with no cards are left out.
 */
export function buildLanes(
  tickets: LaneTicket[],
  groupBy: GroupBy,
  names: { people: Map<string, string>; epics: Map<string, string>; currentUserId: string }
): Lane[] {
  const counts = new Map<string, number>();
  for (const t of tickets) {
    const k = laneKeyOf(t, groupBy);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const keys = [...counts.keys()];
  const label = (k: string) =>
    groupBy === "assignee"
      ? k === UNASSIGNED
        ? "Unassigned"
        : (names.people.get(k) ?? "Someone who left")
      : k === NO_EPIC
        ? "Issues without an epic"
        : (names.epics.get(k) ?? "Epic");
  const rank = (k: string) => {
    if (groupBy === "assignee") return k === names.currentUserId ? 0 : k === UNASSIGNED ? 2 : 1;
    return k === NO_EPIC ? 2 : 1;
  };
  const epicOrder = [...names.epics.keys()];
  keys.sort((a, b) => {
    const r = rank(a) - rank(b);
    if (r !== 0) return r;
    if (groupBy === "epic") return epicOrder.indexOf(a) - epicOrder.indexOf(b);
    return label(a).localeCompare(label(b));
  });
  return keys.map((k) => ({ key: k, label: label(k), tickets: counts.get(k)! }));
}

export interface DropResult {
  ticketId: string;
  toColumnId: string;
  /** Position in the whole column (all rows), the value moveTicket saves. */
  toOrder: number;
  fromLane: string;
  toLane: string;
}

/**
 * Where a dropped card lands. `overId` is a cell id or another card's id. The position is
 * worked out in the whole column, so moving within a row never jumps over another row's cards
 * in a surprising way: the card goes just before the card it was dropped on, or at the end.
 */
export function dropTarget(
  columns: { id: string; tickets: LaneTicket[] }[],
  activeId: string,
  overId: string | null,
  groupBy: GroupBy
): DropResult | null {
  if (!overId || overId === activeId) return null;
  const all = columns.flatMap((c) => c.tickets);
  const active = all.find((t) => t.id === activeId);
  if (!active) return null;
  const fromLane = laneKeyOf(active, groupBy);

  let toColumnId: string;
  let toLane: string;
  let beforeId: string | null = null;
  const cell = parseCellId(overId);
  if (cell) {
    toColumnId = cell.columnId;
    toLane = cell.laneKey;
  } else {
    const over = all.find((t) => t.id === overId);
    if (!over) return null;
    toColumnId = over.columnId;
    toLane = laneKeyOf(over, groupBy);
    beforeId = over.id;
  }
  const column = columns.find((c) => c.id === toColumnId);
  if (!column) return null;
  const rest = [...column.tickets].sort((a, b) => a.order - b.order).filter((t) => t.id !== activeId);
  const at = beforeId ? rest.findIndex((t) => t.id === beforeId) : -1;
  const toOrder = at === -1 ? rest.length : at;
  if (toColumnId === active.columnId && toLane === fromLane) {
    const now = [...column.tickets].sort((a, b) => a.order - b.order).findIndex((t) => t.id === activeId);
    if (now === toOrder) return null;
  }
  return { ticketId: activeId, toColumnId, toOrder, fromLane, toLane };
}

/** Why a card can't change rows, or null when it can. */
export function laneChangeProblem(ticket: LaneTicket, groupBy: GroupBy): string | null {
  if (groupBy !== "epic") return null;
  if (ticket.type === "EPIC") return "An epic can't go inside another epic.";
  if (ticket.type === "SUBTASK") return "A sub-task stays with its parent issue's epic.";
  return null;
}
