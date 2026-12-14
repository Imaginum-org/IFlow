/**
 * Reads a Jira CSV export or a Trello JSON export into one shape (ImportIssue), in the browser:
 * the file never leaves the person's computer whole; only the issues they confirm are sent, in
 * batches (import.actions.ts). Pure functions, unit tested in parse.test.ts.
 *
 * Jira: Filters → Export → "CSV (all fields)". Columns used: Summary, Issue key, Issue id,
 *   Issue Type, Status, Status Category, Priority, Assignee (+ Assignee Id), Reporter (+ Id),
 *   Created, Resolved, Due date, Description, Labels (repeated), Comment (repeated), Parent /
 *   Parent id / Custom field (Epic Link), Story points (any "story point" column).
 * Trello: board menu → Print, export and share → Export as JSON. Lists become statuses; archived
 *   cards and cards in archived lists are left out; checklists are added to the description.
 */

export type ImportSource = "jira" | "trello";
export type ImportType = "EPIC" | "STORY" | "TASK" | "BUG" | "SUBTASK";
export type ImportPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
export type ImportComment = { author: string | null; body: string; at: string | null };

export type ImportIssue = {
  /** Stable id in the source: Jira key, Trello card id. Saved as importedFrom = "<source>:<ref>". */
  ref: string;
  /** What people know it as (Jira key; Trello: none). */
  label: string | null;
  title: string;
  description: string | null;
  type: ImportType;
  /** The status (Jira) or list (Trello) name, mapped to a column in the preview. */
  status: string;
  /** Jira's status category ("To Do", "In Progress", "Done"), a hint for the mapping. */
  statusCategory: string | null;
  priority: ImportPriority;
  /** Name (as the source shows it) of the assignee; matched to a member in the preview. */
  assignee: string | null;
  labels: string[];
  dueDate: string | null;
  storyPoints: number | null;
  parentRef: string | null;
  comments: ImportComment[];
  createdAt: string | null;
  resolvedAt: string | null;
};

export type ParsedImport = {
  source: ImportSource;
  /** The Jira project / Trello board name, when the file says. */
  name: string | null;
  issues: ImportIssue[];
  /** Distinct statuses in first-seen order, with how many issues each. */
  statuses: { name: string; category: string | null; count: number }[];
  /** Distinct assignee names, with how many issues each. */
  people: { name: string; count: number }[];
  /** Things left out or changed, to show before importing. */
  notes: string[];
};

export class ImportFileError extends Error {}

const MAX_ISSUES = 5000;
const DESCRIPTION_MAX = 5000;
const COMMENT_MAX = 2000;
const TITLE_MAX = 255;
const LABEL_MAX = 30;

// ── CSV (RFC 4180: quoted fields, "" escapes, line breaks inside quotes) ─────────────────────

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"' && field === "") quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    if (row.length > 1 || row[0] !== "") rows.push(row);
  }
  return rows;
}

// ── Helpers ───────────────────────────────────────────────────────────────────────────────

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

/** Jira's "06/Dec/23 10:31 AM" (its default), ISO strings, and what Date understands. */
export function parseDate(v: string | null | undefined): string | null {
  const s = v?.trim();
  if (!s) return null;
  const m = /^(\d{1,2})\/([A-Za-z]{3})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?:\s*([AaPp][Mm]))?)?$/.exec(s);
  if (m) {
    const month = MONTHS[m[2]!.toLowerCase()];
    if (month === undefined) return null;
    let year = Number(m[3]);
    if (year < 100) year += 2000;
    let hour = m[4] ? Number(m[4]) : 0;
    if (m[6]) {
      const pm = m[6].toLowerCase() === "pm";
      if (hour === 12) hour = pm ? 12 : 0;
      else if (pm) hour += 12;
    }
    const d = new Date(Date.UTC(year, month, Number(m[1]), hour, m[5] ? Number(m[5]) : 0));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const t = Date.parse(s.includes(" ") && /^\d{4}-\d{2}-\d{2} /.test(s) ? s.replace(" ", "T") : s);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

export function jiraPriority(v: string | null | undefined): ImportPriority {
  const p = (v ?? "").trim().toLowerCase();
  if (["highest", "blocker", "critical", "urgent", "p1"].includes(p)) return "URGENT";
  if (["high", "major", "p2"].includes(p)) return "HIGH";
  if (["low", "lowest", "minor", "trivial", "p4", "p5"].includes(p)) return "LOW";
  return "MEDIUM";
}

export function jiraType(v: string | null | undefined): ImportType {
  const t = (v ?? "").trim().toLowerCase().replace(/[\s_-]/g, "");
  if (t === "epic") return "EPIC";
  if (t === "story" || t === "userstory") return "STORY";
  if (t === "bug" || t === "defect") return "BUG";
  if (t === "subtask") return "SUBTASK";
  return "TASK";
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const cleanLabel = (s: string) => clip(s.trim().replace(/\s+/g, " "), LABEL_MAX);
const JIRA_KEY = /^[A-Z][A-Z0-9_]{0,19}-\d+$/;

function points(v: string | null | undefined): number | null {
  if (!v?.trim()) return null;
  const n = Number(v.trim().replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.min(1000, Math.round(n)) : null;
}

function tally(values: (string | null)[]): { name: string; count: number }[] {
  const m = new Map<string, number>();
  for (const v of values) if (v) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m].map(([name, count]) => ({ name, count }));
}

function summarise(source: ImportSource, name: string | null, issues: ImportIssue[], notes: string[]): ParsedImport {
  const statuses = new Map<string, { name: string; category: string | null; count: number }>();
  for (const i of issues) {
    const s = statuses.get(i.status) ?? { name: i.status, category: i.statusCategory, count: 0 };
    s.count++;
    statuses.set(i.status, s);
  }
  return { source, name, issues: orderParentsFirst(issues), statuses: [...statuses.values()], people: tally(issues.map((i) => i.assignee)), notes };
}

/**
 * Parents before children (epics, then their issues, then sub-tasks), so a parent is always
 * saved before an issue that points at it, whatever batch each lands in.
 */
export function orderParentsFirst(issues: ImportIssue[]): ImportIssue[] {
  const byRef = new Map(issues.map((i) => [i.ref, i]));
  const depth = (i: ImportIssue): number => {
    let d = 0;
    let p = i.parentRef ? byRef.get(i.parentRef) : undefined;
    const seen = new Set([i.ref]);
    while (p && !seen.has(p.ref) && d < 5) {
      seen.add(p.ref);
      d++;
      p = p.parentRef ? byRef.get(p.parentRef) : undefined;
    }
    return d;
  };
  return issues
    .map((i, n) => ({ i, n, d: depth(i) }))
    .sort((a, b) => a.d - b.d || a.n - b.n)
    .map((x) => x.i);
}

// ── Jira CSV ──────────────────────────────────────────────────────────────────────────────

export function parseJiraCsv(text: string): ParsedImport {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new ImportFileError("That file has no issues in it.");
  const header = rows[0]!.map((h) => h.trim());
  const lower = header.map((h) => h.toLowerCase());
  const col = (...names: string[]) => {
    for (const n of names) {
      const i = lower.indexOf(n.toLowerCase());
      if (i >= 0) return i;
    }
    return -1;
  };
  const all = (name: string) => lower.flatMap((h, i) => (h === name ? [i] : []));
  const cSummary = col("Summary");
  const cKey = col("Issue key");
  if (cSummary < 0 || cKey < 0) {
    throw new ImportFileError("This doesn't look like a Jira CSV export: it needs the Summary and Issue key columns.");
  }
  const c = {
    id: col("Issue id"),
    type: col("Issue Type"),
    status: col("Status"),
    statusCategory: col("Status Category"),
    priority: col("Priority"),
    assignee: col("Assignee"),
    assigneeId: col("Assignee Id"),
    reporter: col("Reporter"),
    reporterId: col("Reporter Id"),
    created: col("Created"),
    resolved: col("Resolved"),
    due: col("Due date", "Due Date"),
    description: col("Description"),
    parent: col("Parent", "Parent id"),
    parentId: col("Parent id"),
    epicLink: col("Custom field (Epic Link)", "Epic Link"),
    points: lower.findIndex((h) => /story ?points?( estimate)?\)?$/.test(h)),
    project: col("Project name"),
  };
  const labelCols = all("labels");
  const commentCols = all("comment");
  const at = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");

  const body = rows.slice(1).filter((r) => at(r, cKey) || at(r, cSummary));
  if (body.length > MAX_ISSUES) throw new ImportFileError(`That file has ${body.length} issues; import up to ${MAX_ISSUES} at a time.`);

  // Jira's comments name their author by account id; the Assignee/Reporter columns tell us names.
  const names = new Map<string, string>();
  const idToKey = new Map<string, string>();
  for (const r of body) {
    if (at(r, c.assigneeId) && at(r, c.assignee)) names.set(at(r, c.assigneeId), at(r, c.assignee));
    if (at(r, c.reporterId) && at(r, c.reporter)) names.set(at(r, c.reporterId), at(r, c.reporter));
    if (at(r, c.id) && at(r, cKey)) idToKey.set(at(r, c.id), at(r, cKey));
  }
  const toKey = (v: string) => (JIRA_KEY.test(v) ? v : idToKey.get(v) ?? null);

  let untitled = 0;
  const issues: ImportIssue[] = [];
  const seen = new Set<string>();
  for (const r of body) {
    const key = at(r, cKey);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const title = at(r, cSummary);
    if (!title) untitled++;
    const comments: ImportComment[] = [];
    for (const ci of commentCols) {
      const raw = r[ci]?.trim();
      if (!raw) continue;
      // "06/Dec/23 10:31 AM;<account id>;text" (the text may itself hold semicolons).
      const m = /^([^;]{6,30});([^;]{0,128});([\s\S]*)$/.exec(raw);
      const when = m ? parseDate(m[1]) : null;
      if (m && when) comments.push({ at: when, author: names.get(m[2]!) ?? null, body: clip(m[3]!.trim(), COMMENT_MAX) });
      else comments.push({ at: null, author: null, body: clip(raw, COMMENT_MAX) });
    }
    const parentRaw = at(r, c.parent) || at(r, c.parentId) || at(r, c.epicLink);
    issues.push({
      ref: key,
      label: key,
      title: clip(title || key, TITLE_MAX),
      description: at(r, c.description) ? clip(at(r, c.description), DESCRIPTION_MAX) : null,
      type: jiraType(at(r, c.type)),
      status: at(r, c.status) || "To Do",
      statusCategory: at(r, c.statusCategory) || null,
      priority: jiraPriority(at(r, c.priority)),
      assignee: at(r, c.assignee) || null,
      labels: [...new Set(labelCols.map((i) => at(r, i)).filter(Boolean).map(cleanLabel))],
      dueDate: parseDate(at(r, c.due)),
      storyPoints: points(at(r, c.points)),
      parentRef: parentRaw ? toKey(parentRaw) : null,
      comments: comments.filter((x) => x.body),
      createdAt: parseDate(at(r, c.created)),
      resolvedAt: parseDate(at(r, c.resolved)),
    });
  }
  if (issues.length === 0) throw new ImportFileError("That file has no issues in it.");

  const notes: string[] = [];
  if (untitled) notes.push(`${untitled} issue${untitled === 1 ? " has" : "s have"} no summary; ${untitled === 1 ? "its" : "their"} Jira key is used as the title.`);
  const keys = new Set(issues.map((i) => i.ref));
  const orphan = issues.filter((i) => i.parentRef && !keys.has(i.parentRef)).length;
  if (orphan) notes.push(`${orphan} issue${orphan === 1 ? "'s" : "s'"} parent isn't in this file; they're linked only if that parent was imported before.`);
  if (commentCols.length === 0) notes.push("This export has no Comment columns, so no comments are imported. Export “all fields” to include them.");
  return summarise("jira", c.project >= 0 ? at(body[0]!, c.project) || null : null, issues, notes);
}

// ── Trello JSON ───────────────────────────────────────────────────────────────────────────

type TrelloCard = {
  id?: string;
  name?: string;
  desc?: string;
  idList?: string;
  closed?: boolean;
  due?: string | null;
  idMembers?: string[];
  labels?: { name?: string; color?: string | null }[];
  idChecklists?: string[];
};

/** Trello ids start with the creation time (seconds, hex): the card's "created" date. */
function trelloCreated(id: string): string | null {
  const secs = parseInt(id.slice(0, 8), 16);
  return Number.isFinite(secs) && secs > 1_000_000_000 ? new Date(secs * 1000).toISOString() : null;
}

export function parseTrelloJson(text: string): ParsedImport {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    throw new ImportFileError("That isn't a valid JSON file.");
  }
  const board = j as {
    name?: string;
    lists?: { id?: string; name?: string; closed?: boolean }[];
    cards?: TrelloCard[];
    members?: { id?: string; fullName?: string; username?: string }[];
    checklists?: { id?: string; idCard?: string; name?: string; checkItems?: { name?: string; state?: string; pos?: number }[] }[];
    actions?: { type?: string; date?: string; data?: { text?: string; card?: { id?: string } }; memberCreator?: { fullName?: string; username?: string } }[];
  };
  if (!board || typeof board !== "object" || !Array.isArray(board.cards) || !Array.isArray(board.lists)) {
    throw new ImportFileError("This doesn't look like a Trello board export (Board menu → Print, export and share → Export as JSON).");
  }
  const lists = new Map(board.lists.filter((l) => l.id).map((l) => [l.id!, l]));
  const members = new Map((board.members ?? []).filter((m) => m.id).map((m) => [m.id!, m.fullName?.trim() || m.username || null]));
  const checklists = new Map<string, NonNullable<typeof board.checklists>[number]>();
  for (const cl of board.checklists ?? []) if (cl.id) checklists.set(cl.id, cl);
  const commentsByCard = new Map<string, ImportComment[]>();
  for (const a of board.actions ?? []) {
    if (a.type !== "commentCard" || !a.data?.card?.id || !a.data.text?.trim()) continue;
    const list = commentsByCard.get(a.data.card.id) ?? [];
    list.push({ author: a.memberCreator?.fullName?.trim() || a.memberCreator?.username || null, body: clip(a.data.text.trim(), COMMENT_MAX), at: parseDate(a.date) });
    commentsByCard.set(a.data.card.id, list);
  }

  let archived = 0;
  const issues: ImportIssue[] = [];
  for (const card of board.cards) {
    if (!card.id || typeof card.name !== "string") continue;
    const list = card.idList ? lists.get(card.idList) : undefined;
    if (card.closed || !list || list.closed) {
      archived++;
      continue;
    }
    let description = card.desc?.trim() ?? "";
    for (const id of card.idChecklists ?? []) {
      const cl = checklists.get(id);
      if (!cl?.checkItems?.length) continue;
      const items = [...cl.checkItems].sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0)).map((it) => `- [${it.state === "complete" ? "x" : " "}] ${it.name ?? ""}`);
      description += `${description ? "\n\n" : ""}${cl.name?.trim() || "Checklist"}\n${items.join("\n")}`;
    }
    const assignee = (card.idMembers ?? []).map((id) => members.get(id)).find(Boolean) ?? null;
    issues.push({
      ref: card.id,
      label: null,
      title: clip(card.name.trim() || "Untitled card", TITLE_MAX),
      description: description ? clip(description, DESCRIPTION_MAX) : null,
      type: "TASK",
      status: list.name?.trim() || "List",
      statusCategory: null,
      priority: "MEDIUM",
      assignee,
      labels: [...new Set((card.labels ?? []).map((l) => l.name?.trim() || l.color || "").filter(Boolean).map(cleanLabel))],
      dueDate: parseDate(card.due ?? null),
      storyPoints: null,
      parentRef: null,
      comments: (commentsByCard.get(card.id) ?? []).sort((a, b) => (a.at ?? "").localeCompare(b.at ?? "")),
      createdAt: trelloCreated(card.id),
      resolvedAt: null,
    });
  }
  if (issues.length > MAX_ISSUES) throw new ImportFileError(`That board has ${issues.length} cards; import up to ${MAX_ISSUES} at a time.`);
  if (issues.length === 0) throw new ImportFileError("That board has no open cards to import.");
  // Keep Trello's list order for the status mapping.
  const order = new Map(board.lists.map((l, i) => [l.name?.trim() || "List", i]));
  const parsed = summarise("trello", board.name?.trim() || null, issues, []);
  parsed.statuses.sort((a, b) => (order.get(a.name) ?? 0) - (order.get(b.name) ?? 0));
  if (archived) parsed.notes.push(`${archived} archived card${archived === 1 ? " is" : "s are"} left out.`);
  if ((board.actions?.length ?? 0) >= 1000) parsed.notes.push("Trello exports only the latest 1,000 actions, so older comments may be missing.");
  return parsed;
}

/** Picks the reader by file name and contents. */
export function parseImportFile(name: string, text: string): ParsedImport {
  const trimmed = text.trimStart();
  if (name.toLowerCase().endsWith(".json") || trimmed.startsWith("{")) return parseTrelloJson(text);
  return parseJiraCsv(text);
}
