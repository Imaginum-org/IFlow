import { test } from "node:test";
import assert from "node:assert/strict";
import { sprintDeltas, type SprintSide } from "./events";
import { nextSprintName, planSprintCompletion } from "./complete";
import { burndown, daysLeft, velocity } from "./charts";

const active = (id: string) => id === "s1";
const side = (o: Partial<SprintSide>): SprintSide => ({ sprintId: "s1", points: 3, done: false, counted: true, ...o });

test("adding, removing and moving issues changes the active sprint's remaining work", () => {
  assert.deepEqual(sprintDeltas(side({ sprintId: null }), side({}), active), [{ sprintId: "s1", kind: "ADDED", points: 3, issues: 1 }]);
  assert.deepEqual(sprintDeltas(side({}), side({ sprintId: null }), active), [{ sprintId: "s1", kind: "REMOVED", points: -3, issues: -1 }]);
  assert.deepEqual(sprintDeltas(side({}), side({ sprintId: "s2" }), active), [{ sprintId: "s1", kind: "REMOVED", points: -3, issues: -1 }]);
  assert.deepEqual(sprintDeltas(null, side({}), active), [{ sprintId: "s1", kind: "ADDED", points: 3, issues: 1 }]);
  assert.deepEqual(sprintDeltas(side({}), null, active), [{ sprintId: "s1", kind: "REMOVED", points: -3, issues: -1 }]);
  // Future sprints and the backlog record nothing.
  assert.deepEqual(sprintDeltas(side({ sprintId: null }), side({ sprintId: "s2" }), active), []);
});

test("finishing, reopening and re-estimating", () => {
  assert.deepEqual(sprintDeltas(side({}), side({ done: true }), active), [{ sprintId: "s1", kind: "DONE", points: -3, issues: -1 }]);
  assert.deepEqual(sprintDeltas(side({ done: true }), side({}), active), [{ sprintId: "s1", kind: "REOPENED", points: 3, issues: 1 }]);
  assert.deepEqual(sprintDeltas(side({}), side({ points: 5 }), active), [{ sprintId: "s1", kind: "ESTIMATED", points: 2, issues: 0 }]);
  assert.deepEqual(sprintDeltas(side({ done: true }), side({ done: true, points: 8 }), active), []);
  assert.deepEqual(sprintDeltas(side({}), side({}), active), []);
  // Epics and sub-tasks don't count.
  assert.deepEqual(sprintDeltas(side({ counted: false }), side({ counted: false, done: true }), active), []);
  // Changing type: a story that becomes an epic leaves the sprint; a sub-task that becomes a story joins it.
  assert.deepEqual(sprintDeltas(side({}), side({ counted: false, sprintId: null }), active), [{ sprintId: "s1", kind: "REMOVED", points: -3, issues: -1 }]);
  assert.deepEqual(sprintDeltas(side({ counted: false }), side({}), active), [{ sprintId: "s1", kind: "ADDED", points: 3, issues: 1 }]);
  // Adding an issue that is already done adds nothing to do.
  assert.deepEqual(sprintDeltas(side({ sprintId: null, done: true }), side({ done: true }), active), []);
});

test("completing a sprint keeps done work and moves the rest, sub-tasks with their parent", () => {
  const plan = planSprintCompletion([
    { id: "a", parentId: null, type: "STORY", done: true, points: 5 },
    { id: "b", parentId: null, type: "TASK", done: false, points: 3 },
    { id: "b1", parentId: "b", type: "SUBTASK", done: true, points: null },
    { id: "a1", parentId: "a", type: "SUBTASK", done: false, points: null },
    { id: "c", parentId: null, type: "BUG", done: true, points: null },
    { id: "x1", parentId: "elsewhere", type: "SUBTASK", done: false, points: null },
  ]);
  assert.deepEqual(plan, { completedIssues: 2, completedPoints: 5, move: ["b", "b1", "x1"] });
  assert.equal(nextSprintName("DEV", []), "DEV Sprint 1");
  assert.equal(nextSprintName("DEV", ["DEV Sprint 1", "DEV Sprint 3", "Hotfix week"]), "DEV Sprint 4");
});

test("burndown in the company's days, with scope changes and a falling guideline", () => {
  const tz = "Asia/Kolkata";
  const at = (iso: string) => new Date(iso);
  const pts = burndown({
    start: at("2026-12-07T04:00:00Z"),
    end: at("2026-12-11T12:00:00Z"),
    now: at("2026-12-09T20:00:00Z"), // already 10 Dec in India
    committed: 20,
    events: [
      { at: at("2026-12-07T10:00:00Z"), delta: -5 },
      { at: at("2026-12-08T19:00:00Z"), delta: 3 }, // 9 Dec 00:30 in India
      { at: at("2026-12-09T08:00:00Z"), delta: -8 },
    ],
    timeZone: tz,
  });
  // A Start point at the commitment, then the end of each day.
  assert.deepEqual(pts.map((p) => p.start), [true, false, false, false, false, false]);
  assert.deepEqual(pts.map((p) => p.day), ["2026-12-07", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]);
  assert.deepEqual(pts.map((p) => p.remaining), [20, 15, 15, 10, 10, null]);
  assert.deepEqual(pts.map((p) => p.ideal), [20, 16, 12, 8, 4, 0]);
  assert.equal(daysLeft(at("2026-12-11T12:00:00Z"), at("2026-12-09T20:00:00Z"), tz), 1);
});

test("on its first day a burndown already has a line: the Start point and today", () => {
  const tz = "Asia/Kolkata";
  const pts = burndown({
    start: new Date("2026-12-13T04:00:00Z"),
    end: new Date("2026-12-26T18:00:00Z"),
    now: new Date("2026-12-13T06:00:00Z"),
    committed: 5,
    events: [{ at: new Date("2026-12-13T05:00:00Z"), delta: -5 }],
    timeZone: tz,
  });
  assert.equal(pts.length, 15); // Start + 14 days
  assert.deepEqual(pts.slice(0, 3).map((p) => p.remaining), [5, 0, null]);
  assert.equal(pts.at(-1)!.ideal, 0);
});

test("velocity uses points when the team estimates, issues otherwise", () => {
  const v = velocity([
    { name: "S1", committedPoints: 20, completedPoints: 15, committedIssues: 8, completedIssues: 6 },
    { name: "S2", committedPoints: 18, completedPoints: 18, committedIssues: 7, completedIssues: 7 },
  ]);
  assert.equal(v.unit, "points");
  assert.deepEqual(v.bars[1], { name: "S2", committed: 18, completed: 18 });
  assert.equal(v.average, 16.5);
  const i = velocity([{ name: "S1", committedPoints: 0, completedPoints: 0, committedIssues: 4, completedIssues: 3 }]);
  assert.equal(i.unit, "issues");
  assert.equal(i.average, 3);
  assert.equal(velocity([]).average, null);
});
