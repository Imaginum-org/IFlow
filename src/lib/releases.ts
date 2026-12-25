/**
 * What changed in each version, newest first, in plain words for the people who use IFlow.
 * Shown on /whats-new. How versions work: docs/VERSIONS.md.
 */
export type Release = { version: string; /** YYYY-MM-DD */ date: string; title: string; changes: string[] };

export const RELEASES: Release[] = [
  {
    version: "4.2.1",
    date: "2026-12-25",
    title: "Mac and Linux are on the way",
    changes: ["The website now says that IFlow for Mac and Linux is coming soon. Until then, IFlow works in your browser on both."],
  },
  {
    version: "4.2.0",
    date: "2026-12-25",
    title: "Admins choose each person’s tools",
    changes: [
      "Admin has a new page, Tools and access: turn a tool off for everyone, for Members, for Managers or for one person. It disappears from their menus and its address stays closed.",
      "Every person has a page in Admin with their name, department, role, tools, boards and environments together.",
      "Admins can reactivate someone they deactivated, and change a person’s name and department.",
      "Members only see the expenses they paid for or have a share in. Admins and Managers still see all of them.",
      "You only see the environments someone gave you access to. Before, everyone could read their names.",
      "The audit log also records tools, environments, expenses, and projects that are renamed or deleted.",
    ],
  },
  {
    version: "4.1.1",
    date: "2026-12-25",
    title: "A tidier website",
    changes: [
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
    changes: [
      "A Windows app: IFlow in its own window, with Windows notifications and an unread number on the taskbar, even when the window is closed.",
      "Type, priority, status and people menus show their icons and colours again.",
      "Every version now has a number and a list of what changed: this page.",
    ],
  },
  {
    version: "4.0.0",
    date: "2026-12-24",
    title: "A new look",
    changes: [
      "The website and the whole app redesigned: a deep petrol frame, a yellow marker and hand-drawn pictures.",
      "Clearer charts, with colours checked for colour blindness.",
      "New loading, “page not found” and error screens.",
    ],
  },
  {
    version: "3.6.0",
    date: "2026-12-23",
    title: "Docs, teams and a tidier sidebar",
    changes: [
      "Docs: write pages together, add Google and Word documents, upload files, and go back to earlier versions.",
      "Teams: create one, add people and see their open issues in one place.",
      "A Docs tab on every board.",
      "The sidebar puts boards first, folds its sections and remembers what you opened last.",
      "Chat: pasted pictures show as pictures, plus @channel, emoji, formatting and Mark unread.",
    ],
  },
  {
    version: "3.5.0",
    date: "2026-12-18",
    title: "More ways to see a board",
    changes: [
      "Summary, Timeline, Calendar and Releases tabs on every board.",
      "Quick filters and swimlanes by person or epic.",
      "Flags, start dates, time tracking, file attachments and cloning on issues.",
      "Starred boards and keyboard shortcuts. Press ? to see them.",
    ],
  },
  {
    version: "3.4.0",
    date: "2026-12-14",
    title: "Moving in from other tools",
    changes: [
      "Import from Jira and Trello.",
      "Move an issue to another board. Its old key keeps working.",
      "Pull requests, branches and commits from GitHub on the issues they mention.",
      "An audit log for admins.",
    ],
  },
  {
    version: "3.3.0",
    date: "2026-12-13",
    title: "Sprints, lists and team chat",
    changes: [
      "Scrum boards with a backlog, sprints, story points, burndown and velocity.",
      "List view with saved filters, bulk edit and CSV export.",
      "Team chat, and your company’s logo and name in the app.",
    ],
  },
  {
    version: "3.2.0",
    date: "2026-12-12",
    title: "Issues grow up",
    changes: ["Issue keys and types, epics, sub-tasks, linked issues and watchers.", "Screenshots on issues, and settings for each board."],
  },
  {
    version: "3.1.0",
    date: "2026-12-08",
    title: "IFlow for every company",
    changes: ["Workspaces for many companies, each with its own data.", "Sign-up, invites, password reset and email confirmation.", "The first public website."],
  },
  {
    version: "3.0.0",
    date: "2026-11-05",
    title: "Page Tracker",
    changes: ["Page Tracker follows every page from design to done, with reviews and bugs.", "Meetings with Google Calendar and Meet attendance."],
  },
];
