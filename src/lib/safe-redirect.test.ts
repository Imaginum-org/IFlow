import { test } from "node:test";
import assert from "node:assert/strict";
import { safeCallbackUrl } from "./safe-redirect";

test("keeps in-app paths, with query and hash", () => {
  assert.equal(safeCallbackUrl("/board/abc"), "/board/abc");
  assert.equal(safeCallbackUrl("/wiki/x?tab=1#h"), "/wiki/x?tab=1#h");
  assert.equal(safeCallbackUrl("/"), "/");
  assert.equal(safeCallbackUrl("/loginhistory"), "/loginhistory");
});

test("refuses anything that could leave the site", () => {
  const bad = [
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/\\/evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "/\r/evil.example",
    " /x",
    "javascript:alert(1)",
    "evil.example",
    "",
  ];
  for (const b of bad) assert.equal(safeCallbackUrl(b), "/overview", JSON.stringify(b));
  assert.equal(safeCallbackUrl(null), "/overview");
  assert.equal(safeCallbackUrl(undefined, "/home"), "/home");
  assert.equal(safeCallbackUrl("/" + "a".repeat(3000)), "/overview");
});

test("never returns to an auth page", () => {
  for (const p of ["/login", "/login?x=1", "/signup/", "/LOGIN", "/reset-password#t", "/./login", "/a/../login", "/forgot-password//"]) {
    assert.equal(safeCallbackUrl(p), "/overview", p);
  }
});

test("normalises dot segments", () => {
  assert.equal(safeCallbackUrl("/a/../b"), "/b");
});
