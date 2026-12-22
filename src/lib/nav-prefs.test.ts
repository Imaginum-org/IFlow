import { test } from "node:test";
import assert from "node:assert/strict";
import { NAV_COOKIE, flip, navPrefsCookie, parseNavPrefs, shortBoardList } from "./nav-prefs";

const NONE = { rail: false, closed: [], hidden: [] };

test("the sidebar's cookie survives a round trip, encoded or not", () => {
  const p = { rail: true, closed: ["Team"], hidden: ["/expenses"] };
  const value = navPrefsCookie(p).split(";")[0]!.slice(NAV_COOKIE.length + 1);
  assert.deepEqual(parseNavPrefs(value), p);
  assert.deepEqual(parseNavPrefs(decodeURIComponent(value)), p);
});

test("a broken cookie gives the normal sidebar", () => {
  for (const raw of [undefined, "", "x", "%", "null", "[]", '{"rail":"yes","closed":"Team","hidden":[1,null]}']) assert.deepEqual(parseNavPrefs(raw), NONE);
});

test("flip adds and removes", () => {
  assert.deepEqual(flip(["a"], "b"), ["a", "b"]);
  assert.deepEqual(flip(["a", "b"], "a"), ["b"]);
});

test("boards: starred first, cut at the limit, never without the open one", () => {
  const boards = Array.from({ length: 10 }, (_, i) => ({ id: String(i) }));
  const ids = (l: { id: string }[]) => l.map((b) => b.id).join("");
  assert.equal(ids(shortBoardList(boards, new Set(["8"]), null, 3)), "801");
  assert.equal(ids(shortBoardList(boards, new Set(), "9", 3)), "0129");
  assert.equal(ids(shortBoardList(boards.slice(0, 4), new Set(), null, 3)), "0123");
});
