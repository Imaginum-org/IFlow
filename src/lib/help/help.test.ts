import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { VIDEOS } from "@/components/site/videos";
import { RELEASES, releaseParts } from "@/lib/releases";
import { isPublicPath } from "@/lib/auth.config";
import { ARTICLES, HELP, articleForPage, findArticle, helpHref } from "./articles";
import { parseHelp, parseInline, sections, type Block, type Inline } from "./markdown";
import { PICTURES } from "./pictures";
import { searchHelp, type HelpEntry } from "./search";

const body = (slug: string) => parseHelp(readFileSync(`src/content/help/${slug}.md`, "utf8"));
const inlines = (b: Block): Inline[] =>
  b.t === "p" || b.t === "note" ? b.in : b.t === "ul" || b.t === "ol" ? b.items.flat() : b.t === "table" ? [b.head, ...b.rows].flat(2) : [];
const pictureExists = (name: string) => !!PICTURES[name] && existsSync(`public/site/help/${name}.webp`);

test("every article has a text, and every text is in the list", () => {
  const files = readdirSync("src/content/help").map((f) => f.replace(/\.md$/, ""));
  assert.deepEqual(files.sort(), ARTICLES.map((a) => a.slug).sort());
  assert.equal(new Set(ARTICLES.map((a) => a.slug)).size, ARTICLES.length);
  for (const a of ARTICLES) assert.ok(isPublicPath(helpHref(a.slug)), `${a.slug} opens without signing in`);
});

test("links, pictures and videos in the articles exist", () => {
  for (const a of ARTICLES) {
    const blocks = body(a.slug);
    assert.ok(blocks.length > 3, a.slug);
    const ids = blocks.flatMap((b) => (b.t === "h2" || b.t === "h3" ? [b.id] : []));
    assert.equal(new Set(ids).size, ids.length, `${a.slug}: two headings with the same words`);
    for (const b of blocks) {
      if (b.t === "picture") assert.ok(pictureExists(b.name), `${a.slug}: picture ${b.name}`);
      if (b.t === "video") assert.ok(b.id in VIDEOS, `${a.slug}: video ${b.id}`);
      if (b.t === "table") for (const r of b.rows) assert.equal(r.length, b.head.length, `${a.slug}: a row with too many or too few cells`);
      for (const i of inlines(b)) {
        if (i.t !== "link") {
          // A typo in the marks would show up as stars or brackets on the page.
          if (i.t === "text") assert.doesNotMatch(i.v, /\*\*|\]\(|\[\[|`/, `${a.slug}: ${i.v}`);
          continue;
        }
        const slug = /^\/help\/([a-z-]+)$/.exec(i.href)?.[1];
        assert.ok(slug ? findArticle(slug) : isPublicPath(i.href) || i.href === "/signup", `${a.slug}: link to ${i.href}`);
      }
    }
  }
});

test("releases point at articles and pictures that exist", () => {
  for (const r of RELEASES) {
    if (r.picture) assert.ok(pictureExists(r.picture.name), `${r.version}: picture ${r.picture.name}`);
    for (const c of releaseParts(r).flatMap((p) => p.changes)) if (c.doc) assert.ok(findArticle(c.doc), `${r.version}: ${c.doc}`);
  }
});

test("the marks an article may use", () => {
  assert.deepEqual(parseInline("Press **Save**, or [[Ctrl K]] and `x` in [Boards](/help/boards)."), [
    { t: "text", v: "Press " },
    { t: "bold", v: "Save" },
    { t: "text", v: ", or " },
    { t: "keys", v: ["Ctrl", "K"] },
    { t: "text", v: " and " },
    { t: "code", v: "x" },
    { t: "text", v: " in " },
    { t: "link", v: "Boards", href: "/help/boards" },
    { t: "text", v: "." },
  ]);
  const b = parseHelp("## Who’s who?\n\n- one\n- two\n\n1. first\n2. second\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n> tip\n\n![A board](board)\n\n!video(board)\n<script>");
  assert.deepEqual(b.map((x) => x.t), ["h2", "ul", "ol", "table", "note", "picture", "video", "p"]);
  assert.equal(b[0]!.t === "h2" && b[0]!.id, "whos-who");
  assert.equal(b[3]!.t === "table" && b[3]!.rows.length, 1);
  assert.deepEqual(sections(b).map((s) => [s.id, s.text]), [["whos-who", "one two first second a, b. 1, 2 tip <script>"]]);
});

test("the guide for the page someone is on", () => {
  const on = (p: string) => articleForPage(p)?.slug;
  assert.equal(on("/board/abc"), "boards");
  assert.equal(on("/board/abc/timeline"), "board-views");
  assert.equal(on("/board/abc/backlog"), "sprints");
  assert.equal(on("/admin"), "people-and-roles");
  assert.equal(on("/admin/tools"), "tools-and-access");
  assert.equal(on("/admin/audit"), "workspace");
  assert.equal(on("/chat/xyz"), "chat");
  assert.equal(on("/docs/xyz"), "documents");
  assert.equal(on("/deployments"), undefined);
});

test("search finds the guide people mean", () => {
  const entries: HelpEntry[] = HELP.flatMap((s) => s.articles.map((a) => ({ slug: a.slug, title: a.title, summary: a.summary, group: s.title, words: a.words ?? "", parts: sections(body(a.slug)) })));
  const top = (q: string) => searchHelp(entries, q)[0]?.slug;
  assert.equal(top("jira"), "import");
  assert.equal(top("download windows"), "windows-app");
  assert.equal(top("forgot password"), "account");
  assert.equal(top("how do I invite people"), "people-and-roles");
  assert.equal(top("hide github from someone"), "tools-and-access");
  assert.equal(top("dark mode"), "find-your-way");
  assert.equal(top("burndown"), "sprints");
  assert.equal(top("excel"), "lists-and-filters");
  assert.deepEqual(searchHelp(entries, "zzzz"), []);
  assert.deepEqual(searchHelp(entries, "  "), []);
  const wip = searchHelp(entries, "wip limit")[0]!;
  assert.equal(wip.slug, "boards");
  const blue = searchHelp(entries, "blue warning")[0]!;
  assert.equal(blue.part?.id, "if-windows-shows-a-blue-warning");
});
