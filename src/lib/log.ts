/**
 * Structured server logs: one JSON object per line, so a log drain (Vercel,
 * Better Stack, Datadog...) can filter by `event` and fields.
 *
 *   log.warn("authz.board.denied", { userId, boardId });
 *   // {"ts":"…","level":"warn","event":"authz.board.denied","userId":"…","boardId":"…"}
 *
 * Fields pass through `redact` first: values under secret-looking keys
 * (password, token, secret, cookie, authorization, api key…) are replaced,
 * credentials and secret query parameters are cut out of URLs, errors are
 * reduced to name, message and code (plus up to 5 app stack frames at error
 * level), and long strings are shortened. Still: log ids, not personal data or
 * request bodies. Pure helpers, tested in ./log.test.ts.
 */

type Level = "info" | "warn" | "error";
export type LogFields = Record<string, unknown>;

const REDACTED = "[redacted]";
const MAX_STRING = 500;
const MAX_DEPTH = 4;
const MAX_KEYS = 50;
const MAX_FRAMES = 5;

/** Keys whose values are never logged. */
const SECRET_KEY = /pass(word|wd)?|secret|token|authori[sz]ation|cookie|api[-_]?key|credential|private[-_]?key|signature|hash|^otp$|^code$/i;
/** Query parameters cut out of logged URLs. */
const SECRET_PARAM = /^(code|key|sig|auth)$|token|secret|pass(word|wd)?|api[-_]?key|signature|credential/i;

/** Removes `user:pass@` from URLs and blanks secret query parameters in any string. */
export function scrubString(value: string): string {
  let s = value.replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, `$1${REDACTED}@`);
  s = s.replace(/([?&])([^=&\s#]+)=([^&\s#]*)/g, (m, sep: string, name: string) =>
    SECRET_PARAM.test(name) ? `${sep}${name}=${REDACTED}` : m,
  );
  // Bearer tokens and JWT-shaped strings anywhere in free text.
  s = s.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, `Bearer ${REDACTED}`);
  s = s.replace(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, REDACTED);
  return s.length > MAX_STRING ? `${s.slice(0, MAX_STRING)}…` : s;
}

/**
 * Prisma errors print the failing call with its arguments (emails, password
 * hashes, comment bodies...) above the actual reason, which is the last line.
 * Keep only that line; other errors keep their whole message.
 */
function errorMessage(e: Error): string {
  const message = String(e.message ?? "");
  if (!String(e.name ?? "").startsWith("PrismaClient")) return message;
  const lines = message.split("\n").map((l) => l.trim()).filter(Boolean);
  return lines[lines.length - 1] ?? "";
}

/**
 * `value` if it looks like a record id (letters, digits, `_`, `-`; at most 64
 * characters), otherwise null. For ids taken from unvalidated input, so a
 * caller can't get arbitrary text (an email, a body) written to the logs.
 */
export function logId(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : null;
}

function repoRoot(): string {
  try {
    return typeof process !== "undefined" && typeof process.cwd === "function" ? process.cwd() : "";
  } catch {
    return ""; // runtimes without a working directory
  }
}

/** A frame's file without the machine-specific part: repo-relative under `root`, else its last two segments. */
function shortPath(file: string, root: string): string {
  const f = file
    .replace(/^webpack-internal:\/\/\/(\([^)]*\)\/)?/, "")
    .replace(/^file:\/\//, "")
    .replace(/\\/g, "/")
    .replace(/^\/([A-Za-z]:\/)/, "$1")
    .replace(/^\.\//, "");
  const r = root.replace(/\\/g, "/").replace(/\/+$/, "");
  if (r && f.toLowerCase().startsWith(`${r.toLowerCase()}/`)) return f.slice(r.length + 1);
  if (/^([A-Za-z]:)?\//.test(f)) return f.split("/").slice(-2).join("/");
  return f;
}

/**
 * Up to 5 frames of an error's `stack` as "function (file:line)": app code only
 * (node_modules and Node internals dropped), paths repo-relative. The message
 * line of the stack is never included (Prisma puts call arguments there).
 */
export function stackFrames(stack: unknown, root = repoRoot()): string[] {
  if (typeof stack !== "string") return [];
  const frames: string[] = [];
  for (const raw of stack.split("\n")) {
    const m = /^at (?:(.*?) \((.*):(\d+):\d+\)|(.*):(\d+):\d+)$/.exec(raw.trim());
    if (!m) continue;
    const fn = m[1];
    const file = m[2] ?? m[4] ?? "";
    const line = m[3] ?? m[5];
    if (/node_modules|<anonymous>|^node:|^internal\/|^native$/.test(file)) continue;
    const where = `${shortPath(file, root)}:${line}`;
    frames.push(scrubString(fn ? `${fn} (${where})` : where));
    if (frames.length >= MAX_FRAMES) break;
  }
  return frames;
}

/** A copy of `value` that is safe to log (see file comment). `stack`: add stack frames to errors. */
export function redact(value: unknown, depth = 0, stack = false): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return scrubString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  if (value instanceof Error) {
    const code = (value as { code?: unknown }).code;
    const frames = stack ? stackFrames(value.stack) : [];
    return {
      name: value.name,
      message: scrubString(errorMessage(value)),
      ...(typeof code === "string" || typeof code === "number" ? { code } : {}),
      ...(frames.length > 0 ? { stack: frames } : {}),
    };
  }
  if (depth >= MAX_DEPTH) return "[truncated]";
  if (Array.isArray(value)) return value.slice(0, MAX_KEYS).map((v) => redact(v, depth + 1, stack));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, MAX_KEYS)) {
      out[k] = SECRET_KEY.test(k) ? REDACTED : redact(v, depth + 1, stack);
    }
    return out;
  }
  return String(value); // functions, symbols
}

/**
 * The JSON line for one log entry. `ts`, `level` and `event` can't be overridden
 * by fields. Errors carry stack frames at error level only.
 */
export function formatLog(level: Level, event: string, fields?: LogFields, now = new Date()): string {
  const safe = fields ? (redact(fields, 0, level === "error") as Record<string, unknown>) : {};
  return JSON.stringify({ ...safe, ts: now.toISOString(), level, event: scrubString(event) });
}

function write(level: Level, event: string, fields?: LogFields) {
  let line: string;
  try {
    line = formatLog(level, event, fields);
  } catch {
    line = JSON.stringify({ ts: new Date().toISOString(), level, event: scrubString(event), logError: true });
  }
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const log = {
  info: (event: string, fields?: LogFields) => write("info", event, fields),
  warn: (event: string, fields?: LogFields) => write("warn", event, fields),
  error: (event: string, fields?: LogFields) => write("error", event, fields),
};
