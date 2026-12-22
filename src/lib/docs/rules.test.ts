import { test } from "node:test";
import assert from "node:assert/strict";
import { ancestorsOf, childrenByParent, embedUrlOf, moveProblem, normalizeDocUrl, parseDocContent, providerOf, sheetOrder, startsWithTitle, subtreeIds } from "./rules";

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz";

test("only web addresses can be linked", () => {
  assert.equal(normalizeDocUrl(" docs.google.com/document/d/x "), "https://docs.google.com/document/d/x");
  for (const bad of ["", "javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "hello", "https://a b.com", "https://user:pw@evil.com"]) assert.equal(normalizeDocUrl(bad), null, bad);
});

test("links say where they live", () => {
  const label = (u: string) => providerOf(u).label;
  assert.equal(label(`https://docs.google.com/document/d/${ID}/edit`), "Google Doc");
  assert.equal(label(`https://docs.google.com/spreadsheets/d/${ID}/edit`), "Google Sheet");
  assert.equal(label("https://acme.sharepoint.com/:w:/s/team/abc"), "Word");
  assert.equal(label("https://acme.sharepoint.com/:x:/s/team/abc"), "Excel");
  assert.equal(label("https://1drv.ms/abc"), "Microsoft 365");
  assert.equal(providerOf("https://docs.google.com.evil.com/document/d/x").id, "other");
  assert.equal(providerOf("https://notsharepoint.com/:w:/x").id, "other");
});

test("only Google's own previews are embedded", () => {
  assert.equal(embedUrlOf(`https://docs.google.com/document/d/${ID}/edit?usp=sharing#x`), `https://docs.google.com/document/d/${ID}/preview`);
  assert.equal(embedUrlOf(`https://docs.google.com/presentation/d/${ID}/edit`), `https://docs.google.com/presentation/d/${ID}/embed`);
  for (const no of ["https://evil.com/document/d/" + ID, `http://docs.google.com/document/d/${ID}`, "https://acme.sharepoint.com/:w:/s/x", "https://docs.google.com/document/u/0/", null]) assert.equal(embedUrlOf(no), null);
});

const docs = [
  { id: "a", parentId: null, title: "Page 10" },
  { id: "b", parentId: "a", title: "B" },
  { id: "c", parentId: "b", title: "C" },
  { id: "d", parentId: "gone", title: "page 2" },
];

test("the tree: order, breadcrumbs and moves", () => {
  assert.deepEqual(childrenByParent(docs).get(null)!.map((d) => d.id), ["d", "a"]);
  assert.deepEqual(ancestorsOf(docs, "c").map((d) => d.id), ["a", "b"]);
  assert.deepEqual([...subtreeIds(docs, "a")], ["a", "b", "c"]);
  assert.equal(moveProblem(docs, "a", "d"), null);
  assert.equal(moveProblem(docs, "c", null), null);
  assert.ok(moveProblem(docs, "a", "c"));
  assert.ok(moveProblem(docs, "a", "a"));
  assert.ok(moveProblem(docs, "a", "missing"));
  const deep = Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, parentId: i ? `n${i - 1}` : null, title: "" }));
  assert.ok(moveProblem(deep, null, "n7"));
  assert.equal(moveProblem(deep, null, "n6"), null);
  const loop = [{ id: "x", parentId: "y", title: "" }, { id: "y", parentId: "x", title: "" }];
  assert.ok(ancestorsOf(loop, "x").length <= 2, "a loop in the data doesn't hang");
});

test("every saved content format is read", () => {
  assert.deepEqual(parseDocContent("<p>x</p>"), { "page-0": "<p>x</p>" });
  assert.deepEqual(parseDocContent('["<p>1</p>","<p>2</p>"]'), { "page-0": "<p>1</p>", "page-1": "<p>2</p>" });
  assert.deepEqual(parseDocContent('{"page-0":"a","n":1}'), { "page-0": "a" });
  assert.deepEqual(parseDocContent("[draft] notes"), { "page-0": "[draft] notes" });
  assert.deepEqual(parseDocContent(null), { "page-0": "" });
  assert.deepEqual(sheetOrder(["page-1700000000000", "page-2", "page-0"]), ["page-0", "page-2", "page-1700000000000"]);
  assert.equal(startsWithTitle('{"page-0":"<h1>Q&amp;A <em>notes</em></h1><p></p>"}', "Q&A notes"), true);
  assert.equal(startsWithTitle("<p>hello</p>", "hello"), false);
});
