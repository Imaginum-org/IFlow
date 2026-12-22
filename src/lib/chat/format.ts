/**
 * Slack-style formatting for chat messages: *bold* (or **bold**), _italic_, ~strike~, `code`,
 * ``` blocks, > quotes, - lists and links. It turns text into plain data, never HTML; the browser
 * code builds elements from it, so a message can't inject markup.
 */
export type Inline =
  | { t: "text"; text: string }
  | { t: "code"; text: string }
  | { t: "link"; url: string }
  | { t: "bold" | "italic" | "strike"; children: Inline[] };

export type Block = { t: "text"; text: string } | { t: "pre"; text: string } | { t: "quote"; text: string } | { t: "list"; items: string[] };

const MARKS = [
  ["**", "bold"],
  ["*", "bold"],
  ["_", "italic"],
  ["~~", "strike"],
  ["~", "strike"],
] as const;
/** Characters a mark can't touch from outside, so snake_case, 2*3*4 and @user_name stay as typed. */
const WORD = /[\p{L}\p{N}_*~@]/u;
const MAX_DEPTH = 3;

/** The web address starting at `at`, without the punctuation that follows it in a sentence. */
function urlAt(text: string, at: number): string | null {
  const m = /^https?:\/\/[^\s<>"`]+/i.exec(text.slice(at, at + 2048));
  if (!m) return null;
  let url = m[0];
  for (;;) {
    const last = url[url.length - 1]!;
    if (/[.,;:!?'*~]/.test(last)) url = url.slice(0, -1);
    else if (last === ")" && url.split("(").length < url.split(")").length) url = url.slice(0, -1);
    else break;
  }
  try {
    return new URL(url).hostname ? url : null;
  } catch {
    return null;
  }
}

export function parseInline(text: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  let plain = "";
  const push = (node: Inline) => {
    if (plain) out.push({ t: "text", text: plain });
    plain = "";
    out.push(node);
  };
  let i = 0;
  scan: while (i < text.length) {
    const ch = text[i]!;
    if (ch === "`") {
      const end = text.indexOf("`", i + 1);
      const code = end > 0 ? text.slice(i + 1, end) : "";
      if (code.trim() && !code.includes("\n")) {
        push({ t: "code", text: code });
        i = end + 1;
        continue;
      }
    }
    const prev = text[i - 1] ?? "";
    if ((ch === "h" || ch === "H") && !/[\p{L}\p{N}]/u.test(prev)) {
      const url = urlAt(text, i);
      if (url) {
        push({ t: "link", url });
        i += url.length;
        continue;
      }
    }
    if (depth < MAX_DEPTH && (ch === "*" || ch === "_" || ch === "~") && !WORD.test(prev)) {
      const lineEnd = text.indexOf("\n", i);
      const line = text.slice(0, lineEnd < 0 ? text.length : lineEnd);
      for (const [mark, t] of MARKS) {
        if (!line.startsWith(mark, i)) continue;
        const from = i + mark.length;
        if (!line[from] || /\s/.test(line[from]!) || line[from] === mark[0]) continue;
        for (let end = line.indexOf(mark, from + 1); end > 0; end = line.indexOf(mark, end + 1)) {
          if (/\s/.test(line[end - 1]!) || /[\p{L}\p{N}]/u.test(line[end + mark.length] ?? "") || line[end + mark.length] === mark[0]) continue;
          push({ t, children: parseInline(line.slice(from, end), depth + 1) });
          i = end + mark.length;
          continue scan;
        }
      }
    }
    plain += ch;
    i++;
  }
  if (plain) out.push({ t: "text", text: plain });
  return out;
}

export function parseBlocks(text: string): Block[] {
  const out: Block[] = [];
  const pieces = text.split(/```\n?([\s\S]+?)\n?```\n?/); // odd pieces are code
  pieces.forEach((piece, n) => {
    if (n % 2 === 1) return void out.push({ t: "pre", text: piece });
    const body = n < pieces.length - 1 ? piece.replace(/\n$/, "") : piece;
    if (!body) return;
    for (const line of body.split("\n")) {
      const last = out[out.length - 1];
      const quote = /^> ?(.*)$/.exec(line);
      const item = /^\s*[-*•] +(\S.*)$/.exec(line);
      if (quote) {
        if (last?.t === "quote") last.text += `\n${quote[1]}`;
        else out.push({ t: "quote", text: quote[1]! });
      } else if (item) {
        if (last?.t === "list") last.items.push(item[1]!);
        else out.push({ t: "list", items: [item[1]!] });
      } else if (last?.t === "text") last.text += `\n${line}`;
      else out.push({ t: "text", text: line });
    }
  });
  return out;
}

/** One line without its formatting marks ("*Fix* the `login`" → "Fix the login"), for titles. */
export function plainLine(line: string): string {
  const flat = (nodes: Inline[]): string => nodes.map((n) => (n.t === "link" ? n.url : "children" in n ? flat(n.children) : n.text)).join("");
  return flat(parseInline(line.replace(/^\s*(?:>|[-*•] )\s*/, "").replace(/```/g, ""))).trim();
}
