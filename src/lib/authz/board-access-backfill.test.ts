import { test } from "node:test";
import assert from "node:assert/strict";
import { planBoardAccessBackfill, type BackfillUser } from "./board-access-backfill";

const users: BackfillUser[] = [
  { id: "admin", role: "ADMIN", isActive: true },
  { id: "mgr", role: "MANAGER", isActive: true },
  { id: "ann", role: "MEMBER", isActive: true },
  { id: "bob", role: "MEMBER", isActive: true },
  { id: "gone", role: "MEMBER", isActive: false },
];
const boards = [
  { id: "curated", memberIds: ["ann"] }, // an admin picked Ann only
  { id: "fresh", memberIds: [] as string[] }, // created by "New project": nobody listed
  { id: "ghost", memberIds: ["gone"] }, // only an inactive person listed = never really curated
];
const none = new Map<string, Set<string>>();

test("safe mode: uncurated boards are opened to everyone subject to lists", () => {
  const plan = planBoardAccessBackfill({ users, boards, usage: none, mode: "safe" });
  assert.equal(plan.usersChecked, 3); // mgr, ann, bob (admin bypasses, gone is inactive)
  const fresh = plan.grants.filter((g) => g.boardId === "fresh").map((g) => g.userId).sort();
  assert.deepEqual(fresh, ["ann", "bob", "mgr"]);
  const ghost = plan.grants.filter((g) => g.boardId === "ghost").map((g) => g.userId).sort();
  assert.deepEqual(ghost, ["ann", "bob", "mgr"]);
});

test("safe mode: people with no board at all get every board", () => {
  const plan = planBoardAccessBackfill({ users, boards, usage: none, mode: "safe" });
  const bob = plan.grants.filter((g) => g.userId === "bob").map((g) => g.boardId).sort();
  assert.deepEqual(bob, ["curated", "fresh", "ghost"]);
  assert.ok(plan.grants.some((g) => g.userId === "bob" && g.boardId === "curated" && g.reason === "no-boards"));
});

test("safe mode: a deliberate restriction stays unless the person used the board", () => {
  const withAnnOnFresh = [{ id: "curated", memberIds: ["ann"] }, { id: "other", memberIds: ["bob"] }];
  const p1 = planBoardAccessBackfill({ users, boards: withAnnOnFresh, usage: none, mode: "safe" });
  assert.deepEqual(p1.stillDenied.get("bob"), ["curated"]);
  assert.deepEqual(p1.stillDenied.get("ann"), ["other"]);

  const usage = new Map([["bob", new Set(["curated"])]]);
  const p2 = planBoardAccessBackfill({ users, boards: withAnnOnFresh, usage, mode: "safe" });
  assert.ok(p2.grants.some((g) => g.userId === "bob" && g.boardId === "curated" && g.reason === "used"));
  assert.equal(p2.stillDenied.get("bob"), undefined);
});

test("all mode grants every missing pair (today's visibility)", () => {
  const plan = planBoardAccessBackfill({ users, boards, usage: none, mode: "all" });
  assert.equal(plan.grants.length, plan.wouldLose);
  assert.equal(plan.stillDenied.size, 0);
  // 3 subject users x 3 boards, minus Ann's existing access to "curated".
  assert.equal(plan.wouldLose, 8);
});

test("admins and inactive people are never granted anything", () => {
  const plan = planBoardAccessBackfill({ users, boards, usage: none, mode: "all" });
  assert.ok(!plan.grants.some((g) => g.userId === "admin" || g.userId === "gone"));
});
