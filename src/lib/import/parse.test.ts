import { test } from "node:test";
import assert from "node:assert/strict";
import { ImportFileError, orderParentsFirst, parseCsv, parseDate, parseImportFile, parseJiraCsv, parseTrelloJson } from "./parse";
import { guessColumn, guessMember, statusCategoryOf } from "./mapping";

test("CSV: quotes, escaped quotes, line breaks inside quotes, BOM, CRLF", () => {
  const rows = parseCsv('\uFEFFa,b,c\r\n"x, y","say ""hi""","line1\nline2"\r\n\r\n1,,3');
  assert.deepEqual(rows, [
    ["a", "b", "c"],
    ["x, y", 'say "hi"', "line1\nline2"],
    ["1", "", "3"],
  ]);
});

test("dates: Jira's default format and ISO", () => {
  assert.equal(parseDate("06/Dec/23 10:31 AM"), "2023-12-06T10:31:00.000Z");
  assert.equal(parseDate("06/Dec/23 12:05 AM"), "2023-12-06T00:05:00.000Z");
  assert.equal(parseDate("06/Dec/23 1:05 PM"), "2023-12-06T13:05:00.000Z");
  assert.equal(parseDate("2024-03-01"), "2024-03-01T00:00:00.000Z");
  assert.equal(parseDate("nonsense"), null);
  assert.equal(parseDate(""), null);
});

const JIRA = [
  "Summary,Issue key,Issue id,Issue Type,Status,Status Category,Priority,Assignee,Assignee Id,Reporter,Reporter Id,Created,Resolved,Due date,Description,Labels,Labels,Parent,Custom field (Story point estimate),Comment,Comment,Project name",
  'Sub thing,PROJ-3,10003,Sub-task,In Progress,In Progress,Low,Asha Rao,acc-1,Ben,acc-2,07/Dec/23 9:00 AM,,,,,,10002,,,,Website',
  'Login page,PROJ-2,10002,Story,Done,Done,Highest,Asha Rao,acc-1,Ben,acc-2,06/Dec/23 10:31 AM,08/Dec/23 5:00 PM,2024-01-05,"Build it, carefully\nwith ""care""",frontend,auth,10001,5,"06/Dec/23 11:00 AM;acc-2;Looks good; ship it",,Website',
  "Big epic,PROJ-1,10001,Epic,To Do,To Do,Medium,,,Ben,acc-2,01/Dec/23 9:00 AM,,,,,,,,,,Website",
].join("\n");

test("Jira CSV: fields, comments with names, parents by id, parents first", () => {
  const p = parseJiraCsv(JIRA);
  assert.equal(p.source, "jira");
  assert.equal(p.name, "Website");
  assert.deepEqual(p.issues.map((i) => i.ref), ["PROJ-1", "PROJ-2", "PROJ-3"]);
  const story = p.issues[1]!;
  assert.equal(story.type, "STORY");
  assert.equal(story.priority, "URGENT");
  assert.equal(story.parentRef, "PROJ-1");
  assert.deepEqual(story.labels, ["frontend", "auth"]);
  assert.equal(story.storyPoints, 5);
  assert.equal(story.description, 'Build it, carefully\nwith "care"');
  assert.equal(story.dueDate, "2024-01-05T00:00:00.000Z");
  assert.deepEqual(story.comments, [{ at: "2023-12-06T11:00:00.000Z", author: "Ben", body: "Looks good; ship it" }]);
  assert.equal(p.issues[2]!.type, "SUBTASK");
  assert.equal(p.issues[2]!.parentRef, "PROJ-2");
  assert.deepEqual(p.statuses.map((s) => [s.name, s.count]), [["In Progress", 1], ["Done", 1], ["To Do", 1]]);
  assert.deepEqual(p.people, [{ name: "Asha Rao", count: 2 }]);
});

test("Jira CSV: refuses files that aren't Jira exports", () => {
  assert.throws(() => parseJiraCsv("Name,Email\nA,b@c.d"), ImportFileError);
  assert.throws(() => parseJiraCsv("Summary,Issue key\n"), ImportFileError);
});

const TRELLO = {
  name: "Launch",
  lists: [
    { id: "l1", name: "Doing" },
    { id: "l0", name: "Ideas" },
    { id: "lx", name: "Old", closed: true },
  ],
  members: [{ id: "m1", fullName: "Asha Rao", username: "asha" }],
  checklists: [{ id: "c1", idCard: "5f0000000000000000000001", name: "Steps", checkItems: [{ name: "b", state: "incomplete", pos: 2 }, { name: "a", state: "complete", pos: 1 }] }],
  cards: [
    { id: "5f0000000000000000000001", name: "Write copy", desc: "Hero text", idList: "l1", idMembers: ["m1"], labels: [{ name: "" , color: "green" }, { name: "Marketing" }], idChecklists: ["c1"], due: "2024-02-01T12:00:00.000Z" },
    { id: "5f0000000000000000000002", name: "Archived", idList: "l1", closed: true },
    { id: "5f0000000000000000000003", name: "In closed list", idList: "lx" },
    { id: "5f0000000000000000000004", name: "Idea", idList: "l0" },
  ],
  actions: [{ type: "commentCard", date: "2024-01-02T00:00:00.000Z", data: { text: "Nice", card: { id: "5f0000000000000000000001" } }, memberCreator: { fullName: "Ben" } }],
};

test("Trello JSON: lists, members, labels, checklists, comments; archived left out", () => {
  const p = parseTrelloJson(JSON.stringify(TRELLO));
  assert.equal(p.name, "Launch");
  assert.equal(p.issues.length, 2);
  const c = p.issues.find((i) => i.title === "Write copy")!;
  assert.equal(c.status, "Doing");
  assert.equal(c.assignee, "Asha Rao");
  assert.deepEqual(c.labels, ["green", "Marketing"]);
  assert.equal(c.description, "Hero text\n\nSteps\n- [x] a\n- [ ] b");
  assert.deepEqual(c.comments, [{ author: "Ben", body: "Nice", at: "2024-01-02T00:00:00.000Z" }]);
  assert.equal(c.createdAt, new Date(0x5f000000 * 1000).toISOString());
  // Statuses keep Trello's list order.
  assert.deepEqual(p.statuses.map((s) => s.name), ["Doing", "Ideas"]);
  assert.match(p.notes.join(" "), /2 archived cards/);
  assert.equal(parseImportFile("board.json", JSON.stringify(TRELLO)).source, "trello");
  assert.throws(() => parseTrelloJson("{\"foo\":1}"), ImportFileError);
});

test("parents come before children even when the file lists them later", () => {
  const base = { label: null, description: null, status: "x", statusCategory: null, priority: "MEDIUM" as const, assignee: null, labels: [], dueDate: null, storyPoints: null, comments: [], createdAt: null, resolvedAt: null };
  const out = orderParentsFirst([
    { ...base, ref: "c", title: "c", type: "SUBTASK", parentRef: "b" },
    { ...base, ref: "b", title: "b", type: "STORY", parentRef: "a" },
    { ...base, ref: "a", title: "a", type: "EPIC", parentRef: null },
  ]);
  assert.deepEqual(out.map((i) => i.ref), ["a", "b", "c"]);
});

test("status → column and person → member guesses", () => {
  const cols = [
    { id: "todo", name: "To Do", category: "TODO", order: 0 },
    { id: "doing", name: "In Progress", category: "IN_PROGRESS", order: 1 },
    { id: "done", name: "Done", category: "DONE", order: 2 },
  ];
  assert.equal(guessColumn({ name: "done", category: null }, cols), "done");
  assert.equal(guessColumn({ name: "Code Review", category: "In Progress" }, cols), "doing");
  assert.equal(guessColumn({ name: "Shipped", category: null }, cols), "done");
  assert.equal(guessColumn({ name: "Icebox", category: null }, cols), "todo");
  assert.equal(guessColumn({ name: "Weird", category: "Done" }, cols), "done");
  assert.equal(statusCategoryOf("Won't do", null), "DONE");
  const people = [{ id: "u1", displayName: "Asha Rao", email: "asha@acme.com", username: null }, { id: "u2", displayName: "Ben", email: null, username: "benny" }];
  assert.equal(guessMember("asha rao", people), "u1");
  assert.equal(guessMember("asha", people), "u1");
  assert.equal(guessMember("benny", people), "u2");
  assert.equal(guessMember("Nobody", people), null);
});
