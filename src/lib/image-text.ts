/**
 * Images live inside ordinary text as markdown, ![name](https://res.cloudinary.com/…), each on its
 * own line. The text boxes never show that markdown: they take the text and the images apart to
 * edit them, and put them back together to save. Only Cloudinary-hosted images count as images.
 */
export type TextImage = { alt: string; url: string; /** The markdown exactly as stored. */ raw: string };

const imageRe = () => /!\[([^\]\n]{0,120})\]\((https:\/\/res\.cloudinary\.com\/[A-Za-z0-9_-]+\/image\/upload\/[^\s)]+)\)/g;

export type TextPart = { kind: "text"; text: string } | ({ kind: "image" } & TextImage);

/** Text and images in the order they appear. */
export function parseImageText(value: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of value.matchAll(imageRe())) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ kind: "text", text: value.slice(last, at) });
    parts.push({ kind: "image", alt: m[1] || "image", url: m[2]!, raw: m[0] });
    last = at + m[0].length;
  }
  if (last < value.length) parts.push({ kind: "text", text: value.slice(last) });
  return parts;
}

/* ── Messages and comments: the text, then the images ── */

export function splitImages(value: string): { text: string; images: TextImage[] } {
  const images: TextImage[] = [];
  let text = "";
  for (const p of parseImageText(value)) {
    if (p.kind === "text") text += p.text;
    else {
      images.push({ alt: p.alt, url: p.url, raw: p.raw });
      if (text.endsWith("\n")) text = text.slice(0, -1); // the line break that put the image on its own line
    }
  }
  return { text, images };
}

/** The inverse: splitImages(joinImages(text, images)) gives both back unchanged. */
export function joinImages(text: string, images: Pick<TextImage, "raw">[]): string {
  if (images.length === 0) return text;
  return (text ? `${text}\n` : "") + images.map((i) => i.raw).join("\n");
}

/* ── Longer fields: images stay where they are between paragraphs ── */

/** texts[0], groups[0], texts[1], groups[1], …, texts[n]: always one more text than groups. */
export type Segments = { texts: string[]; groups: TextImage[][] };

export function toSegments(value: string): Segments {
  const texts: string[] = [""];
  const groups: TextImage[][] = [];
  let between = "";
  for (const p of parseImageText(value)) {
    if (p.kind === "text") {
      between = p.text;
      continue;
    }
    const image = { alt: p.alt, url: p.url, raw: p.raw };
    if (groups.length === 0) {
      texts[0] = between.replace(/\n$/, "");
      groups.push([image]);
    } else {
      const text = between.replace(/^\n/, "").replace(/\n$/, "");
      if (text === "" || between === " ") groups[groups.length - 1]!.push(image);
      else {
        texts.push(text);
        groups.push([image]);
      }
    }
    between = "";
  }
  if (groups.length === 0) return { texts: [value], groups };
  texts.push(between.replace(/^\n/, ""));
  return { texts, groups };
}

export function fromSegments({ texts, groups }: Segments): string {
  let out = texts[0] ?? "";
  groups.forEach((group, i) => {
    if (out && !(i > 0 && texts[i] === "")) out += "\n";
    out += group.map((g) => g.raw).join("\n");
    const next = texts[i + 1] ?? "";
    if (next || i < groups.length - 1) out += `\n${next}`;
  });
  return out;
}

/** Puts an image into text number `index` at the cursor. Returns the new value and which text the cursor moves to. */
export function insertIntoSegments(value: string, index: number, start: number, end: number, raw: string): { next: string; focus: number } {
  const { texts, groups } = toSegments(value);
  const i = Math.min(Math.max(index, 0), texts.length - 1);
  const text = texts[i]!;
  const before = text.slice(0, start).replace(/\n$/, "");
  const after = text.slice(Math.max(start, end)).replace(/^\n/, "");
  const next = fromSegments({
    texts: [...texts.slice(0, i), before, after, ...texts.slice(i + 1)],
    groups: [...groups.slice(0, i), [{ alt: "", url: "", raw }], ...groups.slice(i)],
  });
  const count = toSegments(next).texts.length;
  return { next, focus: Math.min(before === "" && i > 0 ? i : i + 1, count - 1) };
}
