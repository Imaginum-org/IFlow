import type { ColumnCategory } from "@prisma/client";

/**
 * The one set of columns every new board starts with (new workspace, new project, new
 * board). Teams add, rename, reorder and delete columns in Board settings.
 *
 * What a board column means, independent of its name. Reports, "my open
 * tasks", completion dates and the Page Tracker mirror use the category, so a
 * team can rename "Done" to "Shipped" without breaking anything.
 */
export const DEFAULT_COLUMNS: ReadonlyArray<{ name: string; order: number; category: ColumnCategory }> = [
  { name: "Backlog", order: 0, category: "BACKLOG" },
  { name: "To Do", order: 1, category: "TODO" },
  { name: "In Progress", order: 2, category: "IN_PROGRESS" },
  { name: "In Review", order: 3, category: "IN_REVIEW" },
  { name: "Done", order: 4, category: "DONE" },
];

export const COLUMN_CATEGORIES: ReadonlyArray<{ value: ColumnCategory; label: string }> = [
  { value: "BACKLOG", label: "Backlog" },
  { value: "TODO", label: "To do" },
  { value: "IN_PROGRESS", label: "In progress" },
  { value: "IN_REVIEW", label: "In review" },
  { value: "DONE", label: "Done" },
];

/** Best guess from a column name; same rules the v1 migration used for existing columns. */
export function guessColumnCategory(name: string): ColumnCategory {
  const n = name.toLowerCase();
  if (/(done|complet|shipped|released|closed)/.test(n)) return "DONE";
  if (/(review|qa|testing)/.test(n)) return "IN_REVIEW";
  if (/(progress|doing|develop)/.test(n)) return "IN_PROGRESS";
  if (/backlog/.test(n)) return "BACKLOG";
  return "TODO";
}

export const isDoneCategory = (c: ColumnCategory | null | undefined) => c === "DONE";

/**
 * Where a new issue goes when nobody picks a column (Create dialog, ⌘K): the first To-do
 * column, else the first Backlog column, else the first column that isn't Done, else the
 * first column. Columns are compared by order.
 */
export function defaultCreateColumn<T extends { id: string; order: number; category: ColumnCategory }>(columns: readonly T[]): T | null {
  const sorted = [...columns].sort((a, b) => a.order - b.order);
  return (
    sorted.find((c) => c.category === "TODO") ??
    sorted.find((c) => c.category === "BACKLOG") ??
    sorted.find((c) => c.category !== "DONE") ??
    sorted[0] ??
    null
  );
}
