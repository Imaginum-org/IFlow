/**
 * Categorical series colours (CSS variables defined per theme in globals.css).
 * Slots are assigned in a fixed order and never cycled: the 9th entity and beyond
 * share the neutral "Other" colour, and must be told apart by their label.
 */
export const SERIES_COLORS = [
  "var(--series-1)",
  "var(--series-2)",
  "var(--series-3)",
  "var(--series-4)",
  "var(--series-5)",
  "var(--series-6)",
  "var(--series-7)",
  "var(--series-8)",
] as const;

export const SERIES_OTHER = "var(--series-other)";

/** Colour for the entity at this stable position (e.g. a board's index by creation order). */
export function seriesColor(index: number): string {
  return index >= 0 && index < SERIES_COLORS.length ? SERIES_COLORS[index] : SERIES_OTHER;
}
