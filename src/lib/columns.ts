import type { ColumnCategory } from "@prisma/client";

/**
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

/** Columns for a quick-start board (used when a project is created). */
export const SIMPLE_COLUMNS: ReadonlyArray<{ name: string; order: number; category: ColumnCategory }> = [
  { name: "To Do", order: 0, category: "TODO" },
  { name: "In Progress", order: 1, category: "IN_PROGRESS" },
  { name: "Done", order: 2, category: "DONE" },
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
