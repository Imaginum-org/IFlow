/** First guesses for the import preview: which column each status goes to, and who each person is. */

export type ImportColumn = { id: string; name: string; category: string; order: number };
export type ImportMember = { id: string; displayName: string; email: string | null; username: string | null };

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** The column category a status most likely means. */
export function statusCategoryOf(name: string, hint: string | null): string {
  const h = hint ? norm(hint) : "";
  if (h === "done" || h === "complete") return "DONE";
  if (h === "in progress") return "IN_PROGRESS";
  const n = norm(name);
  if (/\b(done|closed|resolved|complete[d]?|shipped|released|fixed|won'?t (do|fix)|cancell?ed)\b/.test(n)) return "DONE";
  if (/\b(review|qa|testing|test|verify|verification|approval)\b/.test(n)) return "IN_REVIEW";
  if (/\b(progress|doing|working|develop(ment)?|in dev|started|wip)\b/.test(n)) return "IN_PROGRESS";
  if (/\b(backlog|icebox|ideas?|someday|later)\b/.test(n)) return "BACKLOG";
  if (h === "to do") return "TODO";
  return "TODO";
}

const FALLBACK: Record<string, string[]> = {
  BACKLOG: ["BACKLOG", "TODO"],
  TODO: ["TODO", "BACKLOG"],
  IN_PROGRESS: ["IN_PROGRESS", "IN_REVIEW", "TODO"],
  IN_REVIEW: ["IN_REVIEW", "IN_PROGRESS", "TODO"],
  DONE: ["DONE"],
};

/** A column with the same name, else the first column of the likely category, else the first column. */
export function guessColumn(status: { name: string; category: string | null }, columns: ImportColumn[]): string | null {
  const sorted = [...columns].sort((a, b) => a.order - b.order);
  const same = sorted.find((c) => norm(c.name) === norm(status.name));
  if (same) return same.id;
  for (const cat of FALLBACK[statusCategoryOf(status.name, status.category)] ?? ["TODO"]) {
    const c = sorted.find((x) => x.category === cat);
    if (c) return c.id;
  }
  return sorted[0]?.id ?? null;
}

/** A member whose name, username or email (whole or before the @) matches; null = leave unassigned. */
export function guessMember(name: string, members: ImportMember[]): string | null {
  const n = norm(name);
  if (!n) return null;
  const hit =
    members.find((m) => norm(m.displayName) === n) ??
    members.find((m) => (m.email && (norm(m.email) === n || norm(m.email.split("@")[0]!) === n)) || (m.username && norm(m.username) === n));
  return hit?.id ?? null;
}
