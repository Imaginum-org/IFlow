/**
 * Reading issue keys and Smart Commit commands out of GitHub text, as pure functions
 * (unit tested in keys.test.ts). Same conventions as "GitHub for Jira":
 *
 *  - Pull request titles and commit messages mention issues in capitals: "DEV-42 Fix login".
 *    Lower case there is ignored, so prose like "utf-8" or "sha-256" never links anything.
 *  - Branch names may be lower case ("dev-42-fix-login"), as Git users usually write them.
 *  - A key only links when a board in the company has (or had) that key: see webhook.ts.
 *
 * Smart Commits (Jira's syntax), one or more per line:
 *    DEV-42 #comment Fixed the redirect      → a comment on DEV-42
 *    DEV-42 #done                            → DEV-42 moves to its board's Done column
 *    DEV-42 DEV-43 #in-progress              → both move to In progress
 *    DEV-42 #qa                              → a column whose name is "QA" (letters and digits compared)
 */
import type { ColumnCategory } from "@prisma/client";

const KEY_UPPER = /(?<![A-Za-z0-9])([A-Z][A-Z0-9]{1,9})-([1-9][0-9]{0,6})(?![0-9])/g;
const KEY_ANY_CASE = /(?<![A-Za-z0-9])([A-Za-z][A-Za-z0-9]{1,9})-([1-9][0-9]{0,6})(?![0-9])/g;
export const MAX_KEYS_PER_ITEM = 10;

function collect(text: string, re: RegExp, max: number): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(re)) {
    const key = `${m[1]!.toUpperCase()}-${Number(m[2])}`;
    if (!out.includes(key)) out.push(key);
    if (out.length >= max) break;
  }
  return out;
}

/** Keys written in capitals (PR titles, commit messages). */
export function keysInText(text: string | null | undefined, max = MAX_KEYS_PER_ITEM): string[] {
  return text ? collect(text.slice(0, 5000), KEY_UPPER, max) : [];
}

/** Keys in a branch name, any case. */
export function keysInBranch(name: string | null | undefined, max = MAX_KEYS_PER_ITEM): string[] {
  return name ? collect(name.slice(0, 255), KEY_ANY_CASE, max) : [];
}

/** Keys of a pull request: its title, then its branch. */
export function keysOfPullRequest(title: string | null | undefined, branch: string | null | undefined): string[] {
  const out = keysInText(title);
  for (const k of keysInBranch(branch)) if (!out.includes(k) && out.length < MAX_KEYS_PER_ITEM) out.push(k);
  return out;
}

/** "DEV-42" + "Fix the login redirect!" → "DEV-42-fix-the-login-redirect". */
export function branchNameFor(key: string, title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return slug ? `${key}-${slug}` : key;
}

export type SmartCommand =
  | { kind: "comment"; keys: string[]; text: string }
  | { kind: "transition"; keys: string[]; category: ColumnCategory | null; columnName: string };

const TRANSITIONS: Record<string, ColumnCategory> = {
  done: "DONE",
  close: "DONE",
  closed: "DONE",
  resolve: "DONE",
  resolved: "DONE",
  fix: "DONE",
  fixed: "DONE",
  complete: "DONE",
  completed: "DONE",
  start: "IN_PROGRESS",
  "start-progress": "IN_PROGRESS",
  "in-progress": "IN_PROGRESS",
  progress: "IN_PROGRESS",
  doing: "IN_PROGRESS",
  review: "IN_REVIEW",
  "in-review": "IN_REVIEW",
  "ready-for-review": "IN_REVIEW",
  todo: "TODO",
  "to-do": "TODO",
  reopen: "TODO",
  open: "TODO",
  backlog: "BACKLOG",
};
/** Commands that are Jira's but mean nothing in IFlow: ignored, not treated as a column name. */
const IGNORED = new Set(["time"]);

/** Column names compared by letters and digits only: "In QA" ~ "#in-qa", "QA" ~ "#qa". */
export function columnSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** The Smart Commit commands in a commit message, in order. At most 10. */
export function parseSmartCommits(message: string | null | undefined): SmartCommand[] {
  if (!message) return [];
  const out: SmartCommand[] = [];
  for (const line of message.slice(0, 5000).split(/\r?\n/)) {
    const hash = line.search(/(^|\s)#[a-z]/i);
    if (hash < 0) continue;
    const keys = keysInText(line.slice(0, hash + 1));
    if (keys.length === 0) continue;
    // "#name text #name2 text2": each command runs until the next one.
    const commands = line.slice(hash).matchAll(/#([a-z][a-z0-9-]{0,39})\s*((?:(?!\s#[a-z]).)*)/gi);
    for (const c of commands) {
      const name = c[1]!.toLowerCase();
      const text = (c[2] ?? "").trim();
      if (IGNORED.has(name)) continue;
      if (name === "comment") {
        if (text) out.push({ kind: "comment", keys, text: text.slice(0, 2000) });
      } else {
        out.push({ kind: "transition", keys, category: TRANSITIONS[name] ?? null, columnName: name });
      }
      if (out.length >= 10) return out;
    }
  }
  return out;
}

/** Where a transition command sends an issue on a board: a column id, or null (nothing matches). */
export function transitionColumn<T extends { id: string; name: string; order: number; category: ColumnCategory }>(
  columns: readonly T[],
  cmd: Extract<SmartCommand, { kind: "transition" }>,
): T | null {
  const sorted = [...columns].sort((a, b) => a.order - b.order);
  const byName = sorted.find((c) => columnSlug(c.name) === columnSlug(cmd.columnName));
  if (byName) return byName;
  return cmd.category ? (sorted.find((c) => c.category === cmd.category) ?? null) : null;
}
