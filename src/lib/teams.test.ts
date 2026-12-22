import { test } from "node:test";
import assert from "node:assert/strict";
import { teamColor, teamRights } from "./teams";

const team = (o: Partial<Parameters<typeof teamRights>[1]> = {}) => ({ createdById: "maker", openToJoin: false, isMember: false, ...o });

test("who can do what in a team", () => {
  const outsider = { id: "x", role: "MEMBER" };
  assert.deepEqual(teamRights(outsider, team()), { edit: false, manage: false, join: false });
  assert.deepEqual(teamRights(outsider, team({ openToJoin: true })), { edit: false, manage: false, join: true });
  assert.deepEqual(teamRights(outsider, team({ isMember: true, openToJoin: true })), { edit: true, manage: false, join: false });
  assert.deepEqual(teamRights({ id: "maker", role: "MEMBER" }, team({ isMember: true })), { edit: true, manage: true, join: false });
  for (const role of ["ADMIN", "MANAGER"]) assert.deepEqual(teamRights({ id: "x", role }, team()), { edit: true, manage: true, join: true });
  assert.equal(teamRights({ id: "x", role: "MEMBER" }, team({ createdById: null })).manage, false);
});

test("a team's colour doesn't change", () => assert.equal(teamColor("cmabc"), teamColor("cmabc")));
