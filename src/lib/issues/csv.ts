/**
 * CSV for issue exports (W3). Every cell is quoted when it needs to be, and text that a
 * spreadsheet would run as a formula (=, +, -, @, tab, carriage return at the start) gets a
 * leading apostrophe, so an issue titled "=HYPERLINK(...)" stays text. Pure, see csv.test.ts.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  let s = value;
  if (FORMULA_START.test(s)) s = `'${s}`;
  return /[",\r\n]|^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Header and rows as CSV text with CRLF line ends (what Excel expects). */
export function toCsv(header: readonly string[], rows: readonly (readonly (string | number | boolean | null | undefined)[])[]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** A safe file name part: letters, digits and dashes only. */
export function csvFileName(base: string, now: Date): string {
  const clean = base.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "issues";
  return `${clean}-${now.toISOString().slice(0, 10)}.csv`;
}
