import { readFileSync } from "node:fs";
import path from "node:path";
import { RELEASES, asChange } from "@/lib/releases";
import { HELP, type HelpArticle } from "./articles";
import { parseHelp, sections, type Block } from "./markdown";
import type { HelpEntry } from "./search";

/** Read while the website is built: every /help page is a finished page, nothing reads files later. */
export const articleBody = (slug: string): Block[] => parseHelp(readFileSync(path.join(process.cwd(), "src/content/help", `${slug}.md`), "utf8"));

export const helpIndex = (): HelpEntry[] =>
  HELP.flatMap((s) => s.articles.map((a: HelpArticle) => ({ slug: a.slug, title: a.title, summary: a.summary, group: s.title, words: a.words ?? "", parts: sections(articleBody(a.slug)) })));

/** Versions of IFlow that changed what an article is about, newest first. */
export const releasesAbout = (slug: string) =>
  RELEASES.filter((r) => [r.new, r.better, r.fixed].some((list) => list?.some((c) => asChange(c).doc === slug))).map((r) => ({ version: r.version, title: r.title }));
