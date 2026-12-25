/**
 * IFlow's own docs (/help). This file is the list: what exists, in which order, and the words people
 * search with. The text of each article is src/content/help/<slug>.md, written as described in
 * markdown.ts. Pure, so the app can use the list in the browser.
 *
 * Called /help because /docs is the Docs tool, where a company keeps its own documents.
 */
export type HelpArticle = {
  slug: string;
  title: string;
  /** One line under the title, in lists and in search results. */
  summary: string;
  /** Set when not everyone can do this. */
  who?: string;
  /** Other words people look for. */
  words?: string;
  /** In-app addresses this article is about, for "help with this page". The longest match wins. */
  pages?: string[];
};
export type HelpSection = { title: string; articles: HelpArticle[] };

const ADMINS = "Admins";
const LEADS = "Admins and Managers";

export const HELP: HelpSection[] = [
  {
    title: "Start here",
    articles: [
      { slug: "getting-started", title: "Set up IFlow for your team", summary: "From an empty workspace to a team at work, in five steps.", words: "sign up create workspace begin first onboarding", pages: ["/overview"] },
      { slug: "find-your-way", title: "Find your way around", summary: "The sidebar, search, keyboard shortcuts and colours.", words: "navigation menu theme dark mode shortcuts ctrl k starred recent customize project" },
      { slug: "windows-app", title: "IFlow on Windows, Mac, Linux and phones", summary: "Install the Windows app, or add IFlow to any other device.", words: "download install desktop application exe smartscreen warning mobile android iphone" },
    ],
  },
  {
    title: "Plan and track work",
    articles: [
      { slug: "boards", title: "Boards", summary: "Columns, cards, and who can see what.", words: "kanban column wip limit create board settings swimlane drag delete", pages: ["/board"] },
      { slug: "issues", title: "Issues", summary: "Create one, fill it in, and connect it to other work.", words: "ticket task bug story epic sub-task key comment mention attachment time tracking flag watch clone move link", pages: ["/browse"] },
      { slug: "board-views", title: "Summary, timeline and calendar", summary: "Four other ways to look at the same board.", words: "gantt roadmap dates progress epic", pages: ["/calendar"] },
      { slug: "lists-and-filters", title: "Lists, filters and export", summary: "Find issues, change many at once, and take them to Excel.", words: "bulk edit csv saved filter search excel spreadsheet", pages: ["/issues"] },
      { slug: "sprints", title: "Scrum boards and sprints", summary: "Plan a sprint, run it, and see how it went.", words: "backlog velocity burndown story points agile" },
      { slug: "releases", title: "Releases on a board", summary: "Group issues by the version or launch they belong to.", words: "version launch fix version ship" },
      { slug: "my-tasks-and-reports", title: "Overview, My Tasks and reports", summary: "Your own work, and how the team is doing.", words: "dashboard throughput cycle time overdue workload", pages: ["/my-tasks", "/reports"] },
      { slug: "import", title: "Import from Jira or Trello", summary: "Bring your issues, comments and people over.", who: LEADS, words: "migrate move csv json", pages: ["/import"] },
    ],
  },
  {
    title: "Work together",
    articles: [
      { slug: "chat", title: "Chat", summary: "Channels, direct messages and threads next to the work.", words: "message slack dm channel emoji reaction unread private", pages: ["/chat"] },
      { slug: "documents", title: "Docs", summary: "Write pages together, and keep Google and Word files in one place.", words: "wiki page google docs word microsoft template history confluence table checklist upload", pages: ["/docs"] },
      { slug: "page-tracker", title: "Page Tracker", summary: "Follow every page from design to done, with reviews and bugs.", words: "review approve submission test case qa workload design development testing", pages: ["/page-tracker"] },
      { slug: "meetings", title: "Meetings", summary: "Google Meet calls, repeating or not, with attendance.", words: "calendar google meet invite attendance recurring standup", pages: ["/meetings"] },
      { slug: "teams-and-people", title: "Teams and people", summary: "Who is who, and what each team has open.", words: "profile group department join", pages: ["/teams", "/people"] },
      { slug: "notifications", title: "Notifications", summary: "What IFlow tells you about, and how to follow an issue.", words: "bell alert watch mention unread email" },
      { slug: "expenses", title: "Project expenses", summary: "Log shared costs and see who owes what.", words: "money split pay share cost", pages: ["/expenses"] },
    ],
  },
  {
    title: "Run your workspace",
    articles: [
      { slug: "people-and-roles", title: "Add people and choose roles", summary: "Invites, roles, board access, and what happens when someone leaves.", who: ADMINS, words: "invite user member manager admin deactivate reactivate reset password board access remove", pages: ["/admin"] },
      { slug: "tools-and-access", title: "Choose each person’s tools", summary: "Decide who sees Chat, GitHub Tracker, Environments and the rest.", who: ADMINS, words: "permission hide sidebar turn off restrict", pages: ["/admin/tools", "/admin/people"] },
      { slug: "workspace", title: "Name, logo and audit log", summary: "Make IFlow look like your company, and see who changed what.", who: ADMINS, words: "branding colour company history log", pages: ["/admin/audit"] },
      { slug: "github", title: "Connect GitHub", summary: "Pull requests, branches and commits on the issues they mention.", who: "Admins connect it, everyone sees it", words: "pull request commit branch merge repository", pages: ["/github"] },
      { slug: "environments", title: "Environments", summary: "Keep .env files and secrets in one safe place.", who: "Admins create them and decide who opens each one", words: "env variable secret key password config", pages: ["/environments"] },
    ],
  },
  {
    title: "Your account",
    articles: [
      { slug: "account", title: "Your profile, password and email", summary: "Sign in, change your password, and get back in when you forget it.", words: "forgot reset sign in log out login confirm", pages: ["/profile"] },
    ],
  },
];

export const ARTICLES: HelpArticle[] = HELP.flatMap((s) => s.articles);
export const findArticle = (slug: string): HelpArticle | undefined => ARTICLES.find((a) => a.slug === slug);
export const helpHref = (slug: string): string => `/help/${slug}`;

/** The article about an in-app page ("/admin/tools" → Choose each person's tools), if there is one. */
export function articleForPage(pathname: string): HelpArticle | undefined {
  // The views of a board have articles of their own.
  const view = /^\/board\/[^/]+\/([a-z]+)/.exec(pathname)?.[1];
  const bySlug = view && { summary: "board-views", timeline: "board-views", calendar: "board-views", list: "lists-and-filters", backlog: "sprints", reports: "sprints", releases: "releases", docs: "documents" }[view];
  if (bySlug) return findArticle(bySlug);
  let best: { article: HelpArticle; length: number } | undefined;
  for (const article of ARTICLES)
    for (const page of article.pages ?? [])
      if ((pathname === page || pathname.startsWith(`${page}/`)) && page.length > (best?.length ?? 0)) best = { article, length: page.length };
  return best?.article;
}
