import { test } from "node:test";
import assert from "node:assert/strict";
import { AUDIT_CATEGORIES, auditActor, auditCsv, auditSentence, isAuditCategory, type AuditRow } from "./audit-view";

const row = (action: string, meta: unknown = null, extra: Partial<AuditRow> = {}): AuditRow => ({
  id: "a1",
  action,
  createdAt: new Date("2026-12-14T10:00:00Z"),
  actorId: "u1",
  actorName: "Kamal",
  targetType: null,
  targetId: null,
  targetName: null,
  meta,
  ...extra,
});

test("people and invites read as sentences", () => {
  assert.equal(auditSentence(row("member.invited", { emails: ["a@x.com", "b@x.com"], role: "MEMBER" })), "invited a@x.com, b@x.com as Member");
  assert.equal(auditSentence(row("member.role_changed", { from: "MEMBER", to: "MANAGER" }, { targetName: "Asha" })), "changed Asha's role from Member to Manager");
  assert.equal(
    auditSentence(row("member.board_access_changed", { added: ["Dev", "Design"], removed: ["Ops"] }, { targetName: "Asha" })),
    "changed Asha's board access: added Dev, Design; removed Ops",
  );
  assert.equal(auditSentence(row("member.invited", { emails: ["1", "2", "3", "4", "5", "6"], role: "ADMIN" })), "invited 1, 2, 3, 4 and 2 more as Admin");
});

test("workspace, boards, imports and GitHub", () => {
  assert.equal(
    auditSentence(row("workspace.default_access_changed", { memberFrom: "ALL", member: "DEPARTMENT", managerFrom: "ALL", manager: "ALL" })),
    "changed default board access: new Members get their department's boards",
  );
  assert.equal(auditSentence(row("board.settings_changed", { name: "Web", nameFrom: "Dev", keyFrom: "DEV", keyTo: "WEB" })), "renamed the board Dev to Web; changed its key from DEV to WEB");
  assert.equal(auditSentence(row("board.settings_changed", { name: "Web", keyFrom: "DEV", keyTo: "WEB" })), "changed Web's key from DEV to WEB");
  assert.equal(auditSentence(row("board.deleted", { name: "Old", key: "OLD", issues: 3 })), "deleted the board Old (OLD) and its 3 issues");
  assert.equal(auditSentence(row("issues.imported", { source: "jira", board: "Dev (DEV)", created: 1, skipped: 2 })), "imported 1 issue from Jira into Dev (DEV) (2 already there, skipped)");
  assert.equal(auditSentence(row("github.connected", { account: "acme" })), "connected GitHub (acme)");
  assert.equal(auditSentence(row("workspace.deletion_scheduled", { deleteAfter: "2027-01-13T00:00:00.000Z" })), "scheduled this workspace for deletion on 13 Jan 2027");
  assert.equal(
    auditSentence(row("workspace.updated_by_staff", { before: { plan: "TEAM", status: "TRIAL", seatLimit: 10 }, after: { plan: "BUSINESS", status: "ACTIVE", seatLimit: 10, trialEndsAt: null } })),
    "changed the workspace's plan to Business, status to active",
  );
  assert.equal(auditSentence(row("something.new_thing")), "something new thing");
});

test("tools, access and a person's details", () => {
  const asha = { targetName: "Asha" };
  assert.equal(
    auditSentence(row("workspace.tools_changed", { company: { off: ["expenses"], on: [] }, member: { off: ["github", "environments"], on: [] }, manager: { off: [], on: ["chat"] } })),
    "turned off Project Expenses for everyone; turned off GitHub Tracker, Environments for Members; turned on Chat for Managers",
  );
  assert.equal(auditSentence(row("member.tools_changed", { off: ["github"], on: ["docs"], role: ["chat"] }, asha)), "changed Asha's tools: turned off GitHub Tracker; turned on Docs; set Chat back to follow the role");
  assert.equal(auditSentence(row("member.details_changed", { nameFrom: "Asha", nameTo: "Asha R", departmentFrom: "DEV", departmentTo: "DESIGN" }, asha)), "renamed Asha to Asha R and moved them from Dev to Design");
  assert.equal(auditSentence(row("member.details_changed", { departmentFrom: "DEV", departmentTo: "GENERAL" }, asha)), "moved Asha from Dev to General");
  assert.equal(auditSentence(row("member.reactivated", null, asha)), "reactivated Asha");
  assert.equal(auditSentence(row("member.environment_access_changed", { name: "Staging", level: "view" }, asha)), "gave Asha view access to the environment Staging");
});

test("projects, environments and expenses", () => {
  assert.equal(auditSentence(row("project.deleted", { name: "Old site", boards: 2, issues: 1 })), "deleted the project Old site with its 2 boards and 1 issue");
  assert.equal(auditSentence(row("project.deleted", { name: "Empty", boards: 0, issues: 0 })), "deleted the project Empty");
  assert.equal(auditSentence(row("environment.access_changed", { name: "Staging", canView: 2, canEdit: 1 })), "changed who can open the environment Staging: 2 can view, 1 can edit");
  assert.equal(auditSentence(row("environment.variables_saved", { name: "Staging", keys: ["A", "B", "C", "D", "E", "F"], count: 6 })), "saved A, B, C, D and 2 more in the environment Staging");
  assert.equal(auditSentence(row("environment.variable_deleted", { name: "Staging", keys: ["API_KEY"] })), "deleted API_KEY from the environment Staging");
  assert.equal(auditSentence(row("expense.deleted", { name: "Team lunch", amount: 1250.5 })), "deleted the expense Team lunch (₹1,250.5)");
});

test("staff are never named to customers", () => {
  assert.equal(auditActor({ actorId: null, actorName: null, meta: { staffUserId: "staff_1" } }), "IFlow staff");
  assert.equal(auditActor({ actorId: "u9", actorName: null, meta: null }), "A removed user");
  assert.equal(auditActor({ actorId: "u1", actorName: "Kamal", meta: null }), "Kamal");
});

test("categories and CSV", () => {
  assert.ok(isAuditCategory("people"));
  assert.ok(!isAuditCategory("toString"));
  assert.ok(Object.values(AUDIT_CATEGORIES).every((c) => c.prefixes.length > 0));
  const csv = auditCsv([row("board.created", { name: "=HYPERLINK(1)", key: "X" })]);
  assert.equal(csv.split("\r\n")[0], "Time (UTC),Who,What,Action");
  // A formula in a name stays text.
  assert.ok(csv.includes("created the board =HYPERLINK(1) (X)"));
  assert.ok(!/,=HYPERLINK/.test(csv));
});
