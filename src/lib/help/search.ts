/** Search in IFlow's docs, in the visitor's browser. Pure; the list it searches is /help/search.json. */
export type HelpEntry = {
  slug: string;
  title: string;
  summary: string;
  /** The section of the docs it is in. */
  group: string;
  words: string;
  parts: { id: string; title: string; text: string }[];
};
export type HelpHit = { slug: string; title: string; group: string; /** The part that matched, to open the article there. */ part?: { id: string; title: string }; snippet: string };

const fold = (s: string) => s.toLowerCase().replace(/[’']/g, "'").normalize("NFD").replace(/\p{M}/gu, "");
/** Where a word starts with `q`: "import" finds "Importing", not "important" inside another word's middle. */
const startsAt = (text: string, q: string) => {
  for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + 1)) if (i === 0 || !/[\p{L}\p{N}]/u.test(text[i - 1]!)) return i;
  return -1;
};
const STOP = new Set(["a", "an", "the", "to", "of", "in", "on", "for", "how", "do", "i", "is", "can", "my", "and", "or", "with", "what"]);

function snippet(text: string, word: string): string {
  const at = Math.max(0, startsAt(fold(text), word));
  let from = at < 50 ? 0 : text.lastIndexOf(" ", at - 40) + 1;
  const stop = text.lastIndexOf(". ", at);
  if (stop >= 0 && at - stop < 90) from = stop + 2;
  const cut = text.slice(from, from + 130);
  const to = from + 130 >= text.length ? cut : cut.slice(0, cut.lastIndexOf(" ")) + "…";
  return (from > 0 && from !== stop + 2 ? "…" : "") + to;
}

export function searchHelp(entries: HelpEntry[], query: string, limit = 8): HelpHit[] {
  const all = fold(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const words = all.some((w) => !STOP.has(w)) ? all.filter((w) => !STOP.has(w)) : all;
  if (!words.length) return [];
  const hits: { hit: HelpHit; score: number; found: number }[] = [];
  for (const e of entries) {
    const title = fold(e.title);
    const about = fold(`${e.summary} ${e.words}`);
    const parts = e.parts.map((p) => ({ p, title: fold(p.title), text: fold(p.text) }));
    let score = 0;
    let found = 0;
    for (const w of words) {
      const s =
        startsAt(title, w) >= 0 ? 12 : startsAt(about, w) >= 0 ? 7 : parts.some((p) => startsAt(p.title, w) >= 0) ? 5 : parts.some((p) => startsAt(p.text, w) >= 0) ? 1 : 0;
      if (s) found++;
      score += s;
    }
    if (!found) continue;
    // The part of the article with the most of the words, headings first.
    const best = parts
      .map(({ p, title: t, text }) => ({ p, n: words.reduce((n, w) => n + (startsAt(t, w) >= 0 ? 3 : 0) + (startsAt(text, w) >= 0 ? 1 : 0), 0) }))
      .sort((a, b) => b.n - a.n)[0];
    const inTitle = words.every((w) => startsAt(title, w) >= 0);
    const part = best && best.n > 0 && best.p.id && !inTitle ? best.p : undefined;
    const word = words.find((w) => part && startsAt(fold(part.text), w) >= 0);
    hits.push({ score, found, hit: { slug: e.slug, title: e.title, group: e.group, part: part && { id: part.id, title: part.title }, snippet: part && word ? snippet(part.text, word) : e.summary } });
  }
  // Every word, or, when no guide has them all, the guides with the most of them.
  const most = Math.max(0, ...hits.map((h) => h.found));
  if (most * 2 < words.length) return [];
  return hits
    .filter((h) => h.found === most)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((h) => h.hit);
}
