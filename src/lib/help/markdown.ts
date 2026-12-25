/**
 * The few marks an article in src/content/help may use, turned into data (components/site/help/HelpBody.tsx
 * draws it). Our own small reader instead of a library: the articles are ours, and nothing here can
 * put raw HTML on the page.
 *
 *   ## Heading            ### Smaller heading
 *   A paragraph with **a button's name**, `code`, [[Ctrl K]] keys and [a link](/help/boards).
 *   - a list              1. steps
 *   > a note              | a | table |  (with a | --- | line under the first row)
 *   ![what it shows](name)     public/site/help/name.webp
 *   !video(board)              a clip from components/site/videos.ts
 *
 * One line is one paragraph, list item or row.
 */
export type Inline = { t: "text" | "bold" | "code"; v: string } | { t: "keys"; v: string[] } | { t: "link"; v: string; href: string };
export type Block =
  | { t: "h2" | "h3"; id: string; text: string }
  | { t: "p" | "note"; in: Inline[] }
  | { t: "ul" | "ol"; items: Inline[][] }
  | { t: "table"; head: Inline[][]; rows: Inline[][][] }
  | { t: "picture"; name: string; alt: string }
  | { t: "video"; id: string };

const slug = (s: string) => s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of text.matchAll(/\*\*(.+?)\*\*|`([^`]+)`|\[\[(.+?)\]\]|\[([^\]]+)\]\(([^)\s]+)\)/g)) {
    if (m.index > at) out.push({ t: "text", v: text.slice(at, m.index) });
    if (m[1]) out.push({ t: "bold", v: m[1] });
    else if (m[2]) out.push({ t: "code", v: m[2] });
    else if (m[3]) out.push({ t: "keys", v: m[3].split(" ") });
    else out.push({ t: "link", v: m[4]!, href: m[5]! });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ t: "text", v: text.slice(at) });
  return out;
}

const cells = (line: string) => line.replace(/^\||\|$/g, "").split("|").map((c) => parseInline(c.trim()));

export function parseHelp(source: string): Block[] {
  const out: Block[] = [];
  const list = (t: "ul" | "ol", item: string) => {
    const last = out[out.length - 1];
    if (last?.t === t) last.items.push(parseInline(item));
    else out.push({ t, items: [parseInline(item)] });
  };
  let table: Extract<Block, { t: "table" }> | null = null;
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("|")) {
      if (!table) out.push((table = { t: "table", head: cells(line), rows: [] }));
      else if (!/^[|\s:-]+$/.test(line)) table.rows.push(cells(line));
      continue;
    }
    table = null;
    if (!line) continue;
    let m: RegExpExecArray | null;
    if ((m = /^(##|###) (.+)$/.exec(line))) out.push({ t: m[1] === "##" ? "h2" : "h3", id: slug(m[2]!), text: m[2]! });
    else if ((m = /^- (.+)$/.exec(line))) list("ul", m[1]!);
    else if ((m = /^\d+\. (.+)$/.exec(line))) list("ol", m[1]!);
    else if ((m = /^> (.+)$/.exec(line))) out.push({ t: "note", in: parseInline(m[1]!) });
    else if ((m = /^!\[(.+)\]\(([a-z0-9-]+)\)$/.exec(line))) out.push({ t: "picture", alt: m[1]!, name: m[2]! });
    else if ((m = /^!video\(([a-z]+)\)$/.exec(line))) out.push({ t: "video", id: m[1]! });
    else out.push({ t: "p", in: parseInline(line) });
  }
  return out;
}

const plainInline = (inl: Inline[]) => inl.map((i) => (i.t === "keys" ? i.v.join(" ") : i.v)).join("");

/** The words of an article under each heading, for search. The part before the first heading has no title. */
export function sections(blocks: Block[]): { id: string; title: string; text: string }[] {
  const out = [{ id: "", title: "", text: "" }];
  for (const b of blocks) {
    if (b.t === "h2" || b.t === "h3") {
      out.push({ id: b.id, title: b.text, text: "" });
      continue;
    }
    const text =
      b.t === "p" || b.t === "note" ? plainInline(b.in) : b.t === "ul" || b.t === "ol" ? b.items.map(plainInline).join(" ") : b.t === "table" ? [b.head, ...b.rows].map((r) => r.map(plainInline).join(", ")).join(". ") : "";
    const last = out[out.length - 1]!;
    if (text) last.text += (last.text ? " " : "") + text;
  }
  return out.filter((s) => s.title || s.text);
}
