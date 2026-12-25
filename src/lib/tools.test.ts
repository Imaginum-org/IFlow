import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { choiceOf, cleanTools, closedTools, hasTool, onForRole, TOOLS, toolOfPath, type CompanyTools, type PersonTools } from "./tools";

const company = (c: Partial<CompanyTools> = {}): CompanyTools => ({ company: [], member: [], manager: [], ...c });
const person = (p: Partial<PersonTools> = {}): PersonTools => ({ on: [], off: [], ...p });

test("everything is on until an admin changes it", () => {
  assert.deepEqual(closedTools("MEMBER", company(), person()), []);
  assert.deepEqual(closedTools("MANAGER", company(), person()), []);
});

test("a role's tools apply to that role only", () => {
  const c = company({ member: ["github", "environments"] });
  assert.deepEqual(closedTools("MEMBER", c, person()), ["github", "environments"]);
  assert.deepEqual(closedTools("MANAGER", c, person()), []);
  assert.equal(onForRole("github", "MEMBER", c), false);
});

test("an exception for a person beats the role, both ways", () => {
  const c = company({ member: ["github"] });
  assert.deepEqual(closedTools("MEMBER", c, person({ on: ["github"], off: ["chat"] })), ["chat"]);
  assert.equal(choiceOf("github", person({ on: ["github"] })), "on");
  assert.equal(choiceOf("chat", person({ off: ["chat"] })), "off");
  assert.equal(choiceOf("docs", person()), "role");
});

test("off for the company beats every exception", () => {
  assert.deepEqual(closedTools("MANAGER", company({ company: ["expenses"] }), person({ on: ["expenses"] })), ["expenses"]);
});

test("admins always have every tool", () => {
  const all = TOOLS.map((t) => t.key);
  assert.deepEqual(closedTools("ADMIN", company({ company: all, member: all, manager: all }), person({ off: all })), []);
  assert.equal(hasTool({ role: "ADMIN", toolsOff: ["github"] }, "github"), true);
  assert.equal(hasTool({ role: "MEMBER", toolsOff: ["github"] }, "github"), false);
  assert.equal(hasTool({ role: "MEMBER" }, "github"), true);
});

test("stored lists are cleaned: null, unknown and repeated keys", () => {
  assert.deepEqual(cleanTools(null), []);
  assert.deepEqual(cleanTools(["github", "nope", "chat", "github"]), ["chat", "github"]);
});

test("addresses map to their tool", () => {
  assert.equal(toolOfPath("/chat/abc?m=1"), "chat");
  assert.equal(toolOfPath("/docs"), "docs");
  assert.equal(toolOfPath("/meetings?meeting=1"), "meetings");
  assert.equal(toolOfPath("/page-tracker/x"), "tracker");
  for (const open of ["/overview", "/my-tasks", "/board/1/docs", "/browse/DEV-1", "/profile", "/admin/people/1", "/peoples", null]) assert.equal(toolOfPath(open), null);
});

/** A tool page added later must check the tool too: hiding the menu entry is not enough. */
test("every page of a tool asks whether the tool is on", () => {
  const root = path.join(process.cwd(), "src/app/(app)");
  const pages = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? pages(path.join(dir, e.name)) : e.name === "page.tsx" ? [path.join(dir, e.name)] : []));
  for (const t of TOOLS) {
    const files = pages(path.join(root, t.path));
    assert.ok(files.length > 0, `${t.path} has no page`);
    for (const f of files) assert.match(fs.readFileSync(f, "utf8"), new RegExp(`toolIsClosed\\("${t.key}"\\)`), `${path.relative(root, f)} doesn't check the "${t.key}" tool`);
  }
  assert.match(fs.readFileSync(path.join(root, "board/[boardId]/docs/page.tsx"), "utf8"), /toolIsClosed\("docs"\)/);
});
