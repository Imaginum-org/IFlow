/** Starting points for a new page. Plain HTML in the editor's own vocabulary (src/components/docs/extensions.ts). */
export type DocTemplate = { id: string; name: string; icon: string; description: string; title: string; html: string };

const tasks = (...items: string[]) =>
  `<ul data-type="taskList">${items.map((t) => `<li data-type="taskItem" data-checked="false"><p>${t}</p></li>`).join("")}</ul>`;
const table = (head: string[], ...rows: string[][]) =>
  `<table><tbody><tr>${head.map((h) => `<th><p>${h}</p></th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td><p>${c}</p></td>`).join("")}</tr>`).join("")}</tbody></table>`;
const callout = (tone: string, text: string) => `<div data-callout="${tone}"><p>${text}</p></div>`;

export const DOC_TEMPLATES: DocTemplate[] = [
  {
    id: "meeting-notes",
    name: "Meeting notes",
    icon: "📅",
    description: "Agenda, decisions and who does what",
    title: "Meeting notes",
    html: `<h2>Who was there</h2><p></p><h2>Agenda</h2><ul><li><p></p></li></ul><h2>Decisions</h2>${callout("success", "What we agreed, in one line each.")}<h2>Action items</h2>${tasks("Task, owner and date")}`,
  },
  {
    id: "requirements",
    name: "Product requirements",
    icon: "🎯",
    description: "The problem, the goal and what's in scope",
    title: "Product requirements",
    html: `${table(["Owner", "Status", "Target date"], ["", "Draft", ""])}<h2>Problem</h2><p>Who has this problem, and how do we know?</p><h2>Goal</h2><p>What changes for them when this ships, and how will we measure it?</p><h2>Requirements</h2>${table(["Requirement", "Priority", "Notes"], ["", "Must have", ""], ["", "Nice to have", ""])}<h2>Not in scope</h2><ul><li><p></p></li></ul><h2>Open questions</h2>${tasks("Question, and who can answer it")}`,
  },
  {
    id: "how-to",
    name: "How-to guide",
    icon: "📘",
    description: "Steps someone can follow without asking",
    title: "How to …",
    html: `<p>What this guide helps you do, and when you need it.</p><h2>Before you start</h2><ul><li><p>Access or tools you need</p></li></ul><h2>Steps</h2><ol><li><p>First step</p></li><li><p>Second step</p></li></ol>${callout("warning", "Anything that's easy to get wrong.")}<h2>If something goes wrong</h2><p></p>`,
  },
  {
    id: "decision",
    name: "Decision record",
    icon: "🤝",
    description: "What was decided, why, and the options",
    title: "Decision: …",
    html: `${table(["Status", "Decided by", "Date"], ["Proposed", "", ""])}<h2>Context</h2><p>What made this decision necessary?</p><h2>Options</h2>${table(["Option", "For", "Against"], ["", "", ""], ["", "", ""])}<h2>Decision</h2>${callout("success", "We will …")}<h2>What follows from it</h2><p></p>`,
  },
  {
    id: "retrospective",
    name: "Retrospective",
    icon: "⭐",
    description: "What went well, what didn't, what to change",
    title: "Retrospective",
    html: `<h2>What went well</h2><ul><li><p></p></li></ul><h2>What didn't</h2><ul><li><p></p></li></ul><h2>What we'll change</h2>${tasks("Change, owner and date")}`,
  },
  {
    id: "project-plan",
    name: "Project plan",
    icon: "🚀",
    description: "Goal, milestones, people and risks",
    title: "Project plan",
    html: `<h2>Goal</h2><p></p><h2>Milestones</h2>${table(["Milestone", "Owner", "Due", "Status"], ["", "", "", "Not started"], ["", "", "", "Not started"])}<h2>Team</h2><ul><li><p></p></li></ul><h2>Risks</h2>${callout("warning", "What could stop us, and what we'll do about it.")}<h2>Links</h2><p></p>`,
  },
];
