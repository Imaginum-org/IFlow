import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BOARD_ACL_BYPASS_ROLES,
  boardAccessDecision,
  boardAccessWhere,
  boardManageDecision,
  ticketAccessDecision,
  ticketAccessWhere,
  usersWithBoardAccessWhere,
  usersWithTicketAccessWhere,
  ticketHref,
  ticketHrefIfAllowed,
  linkedTicketView,
} from "./board-policy";

const admin = { id: "a1", role: "ADMIN" as const };
const manager = { id: "m1", role: "MANAGER" as const };
const member = { id: "u1", role: "MEMBER" as const };

test("admins see every board, even with an empty access list", () => {
  assert.equal(boardAccessDecision(admin, []), true);
  assert.equal(boardAccessDecision(admin, ["someone-else"]), true);
});

test("members see only boards that list them", () => {
  assert.equal(boardAccessDecision(member, ["u1", "u2"]), true);
  assert.equal(boardAccessDecision(member, ["u2"]), false);
  assert.equal(boardAccessDecision(member, []), false);
});

test("managers follow the access list like members (decision 2026-12-09)", () => {
  assert.deepEqual(BOARD_ACL_BYPASS_ROLES, ["ADMIN"]);
  assert.equal(boardAccessDecision(manager, ["u2"]), false);
  assert.equal(boardAccessDecision(manager, ["m1"]), true);
});

test("board setup: admins always, managers on boards they can open, members never", () => {
  assert.equal(boardManageDecision(admin, false), true);
  assert.equal(boardManageDecision(manager, true), true);
  assert.equal(boardManageDecision(manager, false), false);
  assert.equal(boardManageDecision(member, true), false);
});

test("a ticket's assignees may work on it without board access", () => {
  const t = { boardMemberIds: ["u2"], assigneeId: null, extraAssigneeIds: [] as string[] };
  assert.equal(ticketAccessDecision(member, t), false);
  assert.equal(ticketAccessDecision(member, { ...t, assigneeId: "u1" }), true);
  assert.equal(ticketAccessDecision(member, { ...t, extraAssigneeIds: ["u1"] }), true);
  assert.equal(ticketAccessDecision(member, { ...t, boardMemberIds: ["u1"] }), true);
  assert.equal(ticketAccessDecision(admin, t), true);
});

test("where-clauses mirror the decisions", () => {
  assert.deepEqual(boardAccessWhere(admin), {});
  assert.deepEqual(boardAccessWhere(member), { members: { some: { id: "u1" } } });
  assert.deepEqual(ticketAccessWhere(admin), {});
  assert.deepEqual(ticketAccessWhere(manager), {
    OR: [
      { board: { members: { some: { id: "m1" } } } },
      { assigneeId: "m1" },
      { extraAssignees: { some: { userId: "m1" } } },
    ],
  });
});

test("user-side where-clauses: who may be assigned on a board (QA-14)", () => {
  assert.deepEqual(usersWithBoardAccessWhere("b1"), {
    OR: [{ role: { in: ["ADMIN"] } }, { accessibleBoards: { some: { id: "b1" } } }],
  });
});

test("user-side where-clauses: who may be notified about a ticket (QA-14)", () => {
  assert.deepEqual(usersWithTicketAccessWhere({ id: "t1", boardId: "b1" }), {
    OR: [
      { role: { in: ["ADMIN"] } },
      { accessibleBoards: { some: { id: "b1" } } },
      { ticketsAssigned: { some: { id: "t1" } } },
      { ticketAssignments: { some: { ticketId: "t1" } } },
    ],
  });
});

test("user-side where-clauses return a fresh role list (callers can't mutate the policy)", () => {
  const w = usersWithBoardAccessWhere("b1");
  (w.OR[0].role.in as string[]).push("MEMBER");
  assert.deepEqual(BOARD_ACL_BYPASS_ROLES, ["ADMIN"]);
});

test("ticketHref opens the board when the viewer may, else My Tasks", () => {
  const t = { id: "t1", boardId: "b1" };
  assert.equal(ticketHref(t, "all"), "/board/b1?ticket=t1");
  assert.equal(ticketHref(t, new Set(["b1"])), "/board/b1?ticket=t1");
  assert.equal(ticketHref(t, new Set(["b2"])), "/my-tasks?ticket=t1");
  assert.equal(ticketHref(t, new Set()), "/my-tasks?ticket=t1");
  assert.equal(ticketHref({ id: "a&b=c", boardId: "x/y" }, "all"), "/board/x%2Fy?ticket=a%26b%3Dc");
});

test("ticketHrefIfAllowed: board, My Tasks for an assignee, else no link", () => {
  const t = { id: "t1", boardId: "b1" };
  const none = new Set<string>();
  assert.equal(ticketHrefIfAllowed(t, "all", none), "/board/b1?ticket=t1");
  assert.equal(ticketHrefIfAllowed(t, new Set(["b1"]), none), "/board/b1?ticket=t1");
  // Board access wins over assignment.
  assert.equal(ticketHrefIfAllowed(t, new Set(["b1"]), new Set(["t1"])), "/board/b1?ticket=t1");
  assert.equal(ticketHrefIfAllowed(t, new Set(["b2"]), new Set(["t1"])), "/my-tasks?ticket=t1");
  assert.equal(ticketHrefIfAllowed(t, new Set(["b2"]), new Set(["t2"])), null);
  assert.equal(ticketHrefIfAllowed(t, new Set(), none), null);
});

test("linkedTicketView withholds board and column names when there is no link", () => {
  const t = { id: "t1", boardId: "b1", board: { name: "Secret" }, column: { name: "Doing" } };
  assert.deepEqual(linkedTicketView(t, "/board/b1?ticket=t1"), { ...t, href: "/board/b1?ticket=t1" });
  assert.deepEqual(linkedTicketView(t, null), { id: "t1", boardId: "b1", board: null, column: null, href: null });
});
