import { test } from "node:test";
import assert from "node:assert/strict";
import { parseBlocks, parseInline, plainLine, type Inline } from "./format";

const show = (nodes: Inline[]): string =>
  nodes.map((n) => (n.t === "text" ? n.text : n.t === "code" ? `<c>${n.text}</c>` : n.t === "link" ? `<a>${n.url}</a>` : `<${n.t[0]}>${show(n.children)}</${n.t[0]}>`)).join("");
const inline = (s: string) => show(parseInline(s));

test("bold, italic, strike and code", () => {
  assert.equal(inline("a *b* c"), "a <b>b</b> c");
  assert.equal(inline("**b c** _i_ ~s~ ~~t~~"), "<b>b c</b> <i>i</i> <s>s</s> <s>t</s>");
  assert.equal(inline("*bold _both_*"), "<b>bold <i>both</i></b>");
  assert.equal(inline("run `npm *x*` now"), "run <c>npm *x*</c> now");
  assert.equal(inline("(*b*), done"), "(<b>b</b>), done");
});

test("ordinary text is left alone", () => {
  for (const s of ["snake_case_name", "2*3*4", "2 * 3 * 4", "@user_name_ hi", "*open", "a ** b", "*a\nb*", "~/bin and ~/etc", "``", "* x *", "http://", "****"]) assert.equal(inline(s), s, s);
});

test("links stop at punctuation, and only http(s) counts", () => {
  assert.equal(inline("see https://a.com/x_y_z?q=1, ok"), "see <a>https://a.com/x_y_z?q=1</a>, ok");
  assert.equal(inline("(https://a.com/b)"), "(<a>https://a.com/b</a>)");
  assert.equal(inline("https://en.wikipedia.org/wiki/A_(b)."), "<a>https://en.wikipedia.org/wiki/A_(b)</a>.");
  assert.equal(inline("*https://a.com*"), "<b><a>https://a.com</a></b>");
  assert.equal(inline("javascript:alert(1)"), "javascript:alert(1)");
});

test("blocks: code, quotes and lists", () => {
  assert.deepEqual(parseBlocks("hi\n```\nx = 1\n```\nbye"), [{ t: "text", text: "hi" }, { t: "pre", text: "x = 1" }, { t: "text", text: "bye" }]);
  assert.deepEqual(parseBlocks("> a\n> b\nc"), [{ t: "quote", text: "a\nb" }, { t: "text", text: "c" }]);
  assert.deepEqual(parseBlocks("- a\n- b"), [{ t: "list", items: ["a", "b"] }]);
  assert.deepEqual(parseBlocks("a\n\nb"), [{ t: "text", text: "a\n\nb" }]);
});

test("titles drop the marks, and long messages stay fast", () => {
  assert.equal(plainLine("> *Fix* the `login`"), "Fix the login");
  const started = Date.now();
  parseInline("*a ".repeat(1333));
  parseInline("_*~".repeat(1333));
  assert.ok(Date.now() - started < 500);
});
