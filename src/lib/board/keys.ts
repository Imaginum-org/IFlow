/**
 * Board keys and issue keys (Jira style): a board has a short key such as DEV, and its
 * issues are DEV-1, DEV-2… The number lives on the ticket (Ticket.number, assigned by the
 * database); the key shown to people is always built here, never stored.
 *
 * suggestBoardKey / uniqueBoardKey follow exactly the same rules as the SQL functions
 * iflow_board_key_base / iflow_unique_board_key in the M1 migration
 * (prisma/migrations/20261212120000_issue_keys_and_types), which pick keys for boards
 * created without one. Change both together.
 */

/** 2-10 characters, A-Z and 0-9, starting with a letter (the database checks the same). */
export const BOARD_KEY_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;
export const BOARD_KEY_RULES = "2 to 10 letters or digits, starting with a letter";

export function isValidBoardKey(key: string): boolean {
  return BOARD_KEY_PATTERN.test(key);
}

/** What someone typed as a key, cleaned up: upper case, spaces and symbols removed. */
export function normalizeBoardKey(input: string): string {
  return input.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 10);
}

/**
 * A key from a board's name: one word gives its first three letters ("Engineering" → ENG),
 * several give their initials ("Website relaunch" → WR, up to four). The word "board" is
 * ignored when there's anything else ("Dev Board" → DEV).
 */
export function suggestBoardKey(name: string): string {
  const words = name
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .toUpperCase()
    .split(" ")
    .filter(Boolean);
  let kept = words.filter((w) => w !== "BOARD");
  if (kept.length === 0) kept = words;
  let key = "";
  if (kept.length === 1) key = kept[0].slice(0, 3);
  else if (kept.length > 1) key = kept.slice(0, 4).map((w) => w[0]).join("");
  key = key.replace(/^[0-9]+/, "");
  if (key.length < 2) {
    const letters = name.replace(/[^A-Za-z]/g, "").toUpperCase();
    key = letters.length >= 2 ? letters.slice(0, 3) : "BRD";
  }
  return key;
}

/** `base`, or base2, base3… if a board in the company has (or had) that key. */
export function uniqueBoardKey(base: string, taken: ReadonlySet<string>): string {
  let candidate = base;
  for (let n = 2; taken.has(candidate); n++) {
    candidate = base.slice(0, 10 - String(n).length) + String(n);
  }
  return candidate;
}

/** DEV + 42 → "DEV-42". */
export function issueKey(boardKey: string, number: number): string {
  return `${boardKey}-${number}`;
}

/** "dev-42" → { boardKey: "DEV", number: 42 }; null when it isn't an issue key. */
export function parseIssueKey(input: string): { boardKey: string; number: number } | null {
  const m = /^\s*([A-Za-z][A-Za-z0-9]{1,9})-(\d{1,9})\s*$/.exec(input);
  if (!m) return null;
  const number = Number(m[2]);
  if (!Number.isSafeInteger(number) || number < 1) return null;
  return { boardKey: m[1].toUpperCase(), number };
}
