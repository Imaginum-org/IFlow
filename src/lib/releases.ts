/**
 * What changed in each version, newest first, in plain words for the people who use IFlow.
 * Shown inside IFlow (Help, What's new) and on the website (/whats-new). How versions work: docs/VERSIONS.md.
 */

/** `doc` is the slug of the article in IFlow's docs that explains it (src/lib/help/articles.ts). */
export type Change = string | { text: string; doc: string };
export type Release = {
  version: string;
  /** YYYY-MM-DD */
  date: string;
  title: string;
  /** Things IFlow couldn't do before. */
  new?: Change[];
  /** Things that work or look better. */
  better?: Change[];
  fixed?: Change[];
  /** A picture from public/site/help, by name. */
  picture?: { name: string; alt: string };
};

export const asChange = (c: Change): { text: string; doc?: string } => (typeof c === "string" ? { text: c } : c);

/** The parts of a release that have something in them, in the order they are shown. */
export const releaseParts = (r: Release): { kind: "new" | "better" | "fixed"; label: string; changes: { text: string; doc?: string }[] }[] =>
  ([["new", "New"], ["better", "Better"], ["fixed", "Fixed"]] as const).flatMap(([kind, label]) => (r[kind]?.length ? [{ kind, label, changes: r[kind]!.map(asChange) }] : []));

/** "4.3" from "4.3.1": only a change in this part means there is something new to read. */
export const featureVersion = (v: string) => v.split(".").slice(0, 2).join(".");

export const RELEASES: Release[] = [
  {
    version: "4.3.0",
    date: "2026-12-26",
    title: "Docs for IFlow, and a Help button",
    new: [
      { text: "IFlow has its own docs: guides with pictures for every part of IFlow, with search. Open them from the ? button or on the website under Docs.", doc: "find-your-way" },
      "A Help button in the top bar: the guide for the page you’re on, what’s new, keyboard shortcuts, and a way to ask us.",
      { text: "A Windows button in the top bar gets you the Windows app. You only see it in a browser on Windows, and you can hide it.", doc: "windows-app" },
      "What’s new opens inside IFlow. Every release lists what is new, better and fixed, with a link to the guide. A yellow dot on the Help button tells you there is something to read.",
    ],
    better: ["The search box (Ctrl K) also finds guides.", "The website says “Open IFlow” instead of “Sign in” when you already use it in that browser."],
  },
  {
    version: "4.2.1",
    date: "2026-12-25",
    title: "Mac and Linux are on the way",
    better: [{ text: "The website now says that IFlow for Mac and Linux is coming soon. Until then, IFlow works in your browser on both.", doc: "windows-app" }],
  },
  {
    version: "4.2.0",
    date: "2026-12-25",
    title: "Admins choose each person’s tools",
    picture: { name: "tools", alt: "Tools and access in Admin: a switch per tool for everyone, for Members and for Managers." },
    new: [
      { text: "Admin has a new page, Tools and access: turn a tool off for everyone, for Members, for Managers or for one person. It disappears from their menus and its address stays closed.", doc: "tools-and-access" },
      { text: "Every person has a page in Admin with their name, department, role, tools, boards and environments together.", doc: "people-and-roles" },
      { text: "Admins can reactivate someone they deactivated, and change a person’s name and department.", doc: "people-and-roles" },
    ],
    better: [
      { text: "Members only see the expenses they paid for or have a share in. Admins and Managers still see all of them.", doc: "expenses" },
      { text: "You only see the environments someone gave you access to. Before, everyone could read their names.", doc: "environments" },
      { text: "The audit log also records tools, environments, expenses, and projects that are renamed or deleted.", doc: "workspace" },
    ],
  },
  {
    version: "4.1.1",
    date: "2026-12-25",
    title: "A tidier website",
    fixed: [
      "An address that doesn’t exist now says so, instead of asking you to sign in.",
      "The product videos have one clear play button, and nothing covers the picture while they play.",
      "The home page, the sign-in page and the Terms and Privacy pages line up better on phones and small laptops.",
      "The initials of people in the examples are easier to read.",
    ],
  },
  {
    version: "4.1.0",
    date: "2026-12-25",
    title: "IFlow for Windows",
    new: [
      { text: "A Windows app: IFlow in its own window, with Windows notifications and an unread number on the taskbar, even when the window is closed.", doc: "windows-app" },
      "Every version now has a number and a list of what changed: this page.",
    ],
    fixed: [{ text: "Type, priority, status and people menus show their icons and colours again.", doc: "issues" }],
  },
  {
    version: "4.0.0",
    date: "2026-12-24",
    title: "A new look",
    new: [{ text: "The website and the whole app redesigned: a deep petrol frame, a yellow marker and hand-drawn pictures.", doc: "find-your-way" }],
    better: [{ text: "Clearer charts, with colours checked for colour blindness.", doc: "my-tasks-and-reports" }, "New loading, “page not found” and error screens."],
  },
  {
    version: "3.6.0",
    date: "2026-12-23",
    title: "Docs, teams and a tidier sidebar",
    picture: { name: "documents", alt: "The Docs page of a project: a tree of documents on the left and the documents as a list." },
    new: [
      { text: "Docs: write pages together, add Google and Word documents, upload files, and go back to earlier versions.", doc: "documents" },
      { text: "Teams: create one, add people and see their open issues in one place.", doc: "teams-and-people" },
      { text: "A Docs tab on every board.", doc: "documents" },
      { text: "Chat: @channel, emoji, formatting and Mark unread.", doc: "chat" },
    ],
    better: [{ text: "The sidebar puts boards first, folds its sections and remembers what you opened last.", doc: "find-your-way" }],
    fixed: [{ text: "Pictures pasted into chat and issues show as pictures.", doc: "chat" }],
  },
  {
    version: "3.5.0",
    date: "2026-12-18",
    title: "More ways to see a board",
    picture: { name: "timeline", alt: "The Timeline tab of a board: epics and their issues as bars across the weeks." },
    new: [
      { text: "Summary, Timeline, Calendar and Releases tabs on every board.", doc: "board-views" },
      { text: "Quick filters and swimlanes by person or epic.", doc: "boards" },
      { text: "Flags, start dates, time tracking, file attachments and cloning on issues.", doc: "issues" },
      { text: "Starred boards and keyboard shortcuts. Press ? to see them.", doc: "find-your-way" },
    ],
  },
  {
    version: "3.4.0",
    date: "2026-12-14",
    title: "Moving in from other tools",
    new: [
      { text: "Import from Jira and Trello.", doc: "import" },
      { text: "Move an issue to another board. Its old key keeps working.", doc: "issues" },
      { text: "Pull requests, branches and commits from GitHub on the issues they mention.", doc: "github" },
      { text: "An audit log for admins.", doc: "workspace" },
    ],
  },
  {
    version: "3.3.0",
    date: "2026-12-13",
    title: "Sprints, lists and team chat",
    new: [
      { text: "Scrum boards with a backlog, sprints, story points, burndown and velocity.", doc: "sprints" },
      { text: "List view with saved filters, bulk edit and CSV export.", doc: "lists-and-filters" },
      { text: "Team chat.", doc: "chat" },
      { text: "Your company’s logo and name in the app.", doc: "workspace" },
    ],
  },
  {
    version: "3.2.0",
    date: "2026-12-12",
    title: "Issues grow up",
    new: [
      { text: "Issue keys and types, epics, sub-tasks, linked issues and watchers.", doc: "issues" },
      { text: "Screenshots on issues.", doc: "issues" },
      { text: "Settings for each board.", doc: "boards" },
    ],
  },
  {
    version: "3.1.0",
    date: "2026-12-08",
    title: "IFlow for every company",
    new: [
      { text: "Workspaces for many companies, each with its own data.", doc: "getting-started" },
      { text: "Sign-up, invites, password reset and email confirmation.", doc: "account" },
      "The first public website.",
    ],
  },
  {
    version: "3.0.0",
    date: "2026-11-05",
    title: "Page Tracker",
    new: [
      { text: "Page Tracker follows every page from design to done, with reviews and bugs.", doc: "page-tracker" },
      { text: "Meetings with Google Calendar and Meet attendance.", doc: "meetings" },
    ],
  },
];
