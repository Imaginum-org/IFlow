# IFlow features (v1)

Roles: **Admin** (manages the workspace), **Manager** (leads work, reviews, and sets up the boards they can open:
name, key and columns), **Member**. Everyone, Admins included, can be assigned board issues.
"Code" points at the main files for each feature.

## Workspace and people

| Feature | What it does | Who | Code |
| --- | --- | --- | --- |
| Company workspaces | Each customer company is one workspace (Organization). Data never crosses workspaces. | everyone | `src/lib/prisma.ts`, [MULTI_TENANCY.md](MULTI_TENANCY.md) |
| Company branding | Admin → Workspace: the company's name, logo (PNG, JPEG or WebP up to 512 KB, checked by its bytes and stored in Postgres) and colour. Everyone sees "<Company> on IFlow" at the top of the sidebar, with the logo or the company's initials on its colour. Invites (page and email) show the logo too. The logo is served from `/api/public/logo/<company>` with a no-script policy, so emails can load it. | Admin | `src/app/(app)/admin/WorkspaceBrandingCard.tsx`, `src/server/actions/branding.actions.ts`, `src/lib/branding.ts`, `src/components/shared/CompanyMark.tsx` |
| Self-serve sign-up | `/signup` creates a workspace (14-day trial of Team), its first admin, a starter project, board, labels and three getting-started tickets. Can be turned off with `SIGNUP_MODE=closed`. | anyone | `src/server/auth/account.actions.ts`, `src/server/auth/workspace.ts` |
| Invite by email | Admins invite up to 50 people at once with a role and department. Each invite is a 7-day, single-use link (emailed, and copyable). Pending invites can be resent (new link) or cancelled. | Admin | `src/server/actions/invite.actions.ts`, `src/app/(app)/people/InviteModal.tsx` |
| Join from an invite | `/invite/[token]`: the person sets their name and password and lands in the workspace, with the boards the workspace's default board access gives their role. | invitee | `src/server/auth/invite.actions.ts` |
| Add with username | The original flow: admin creates a username and temporary password; the person must change it at first sign-in. | Admin | `src/server/actions/user.actions.ts` |
| Seat limits | When a workspace has a seat limit, active members plus pending invites can't exceed it. | system | `src/lib/seats.ts` |
| Roles and board access | Admin / Manager / Member, and per-person board access. Board access is enforced on the server: people see and change only boards they're listed on (Admins see every board; assignees can always open their own tickets), and @mentions and assignment notifications only reach people who can see the board. | Admin | `src/app/(app)/people`, `src/server/actions/user.boards.ts`, `src/lib/authz/boards.ts` |
| Default board access | Admin → Default board access: which boards new people get, separately for new Members and new Managers: every board (the default), their department's boards plus General ones, or none. Applies to invites, people added by username, and new boards whose creator picks nobody. People already in the workspace keep their boards. Admins always see every board. | Admin | `src/lib/authz/default-access.ts`, `src/lib/default-access-db.ts`, `src/app/(app)/admin/DefaultAccessCard.tsx` |
| Tools and access | Admin → Tools and access: which tools (Chat, Docs, Page Tracker, GitHub Tracker, Environments and so on) are on for everyone, for Members and for Managers. A person's page (`/admin/people/[id]`) can turn single tools on or off for them. Off for everyone beats an exception; an exception beats the role. Off means closed: no menu entry, search result or notification, the address says "You don't have access to…", and the server refuses the tool's actions. Overview, My Tasks, boards and the profile are always open, and Admins always have every tool. A change is picked up within 30 seconds. | Admin | `src/lib/tools.ts`, `src/lib/authz/tools.ts`, `src/server/actions/tools.actions.ts`, `src/app/(app)/admin/tools` |
| A person's page | `/admin/people/[id]`: name, department, role, password reset, deactivate and reactivate, tools, boards and environments in one place. Reactivating takes a seat and gives back the role, boards and tools they had. | Admin | `src/app/(app)/admin/people/[userId]` |
| Audit log | Invites, joins, role, board, environment and tool changes, name and department changes, deactivations and reactivations, password resets, boards and projects created, changed or deleted, environments and their variables (names, never values), expenses added or deleted, default access, imports, GitHub connections and staff changes are recorded. Admin → Audit log lists them newest first, in plain sentences, filtered by person, kind and date, with a CSV download (up to 5,000 rows). IFlow staff see them in the console. | Admin | `src/app/(app)/admin/audit`, `src/lib/audit-view.ts`, `src/lib/audit-query.ts`, `src/lib/audit.ts` |
| Profiles and workload | Open and completed work per person, activity heatmap, recent activity, presence. | everyone | `src/app/(app)/people`, `src/app/(app)/profile` |

## Account security

| Feature | What it does | Code |
| --- | --- | --- |
| Sign in with email or username | Rate-limited (10 tries per account and 50 per network every 15 minutes). | `src/lib/auth.ts` |
| Forgot / reset password | Emailed 1-hour, single-use link, only to confirmed emails. Signs out every other session. | `src/app/(auth)/forgot-password`, `reset-password` |
| Confirm email | Banner in the app until the email is confirmed. The link only works while signed in as that person. | `src/components/shared/AccountBanner.tsx`, `src/app/(auth)/verify-email` |
| Change email | On My Profile; needs the current password; the new address must be confirmed again. | `src/components/people/AccountEmailCard.tsx` |
| Sign out everywhere on password change | Any password change or reset ends all other sessions within about 30 seconds. | `User.sessionVersion`, `src/lib/auth.ts` |

## Work tracking

| Feature | What it does | Code |
| --- | --- | --- |
| Projects | Group boards, tracked pages, wiki notebooks and meetings. Admins create, rename and delete them from the project switcher. A new project starts with one board, named after it, with the standard columns. | `src/server/actions/project.actions.ts`, `src/components/shared/ProjectSwitcher.tsx` |
| Kanban boards | Columns, drag and drop, quick add, priorities, due dates, labels, several assignees, comments with @mentions, activity history. A WIP limit shows a warning when a column is over it; it doesn't block moves. Issue descriptions and comments take screenshots: paste, drop or pick an image and it shows as a thumbnail that opens full size (Cloudinary). Cards show an issue's epic and how many sub-tasks it has. | `src/app/(app)/board`, `src/components/board` |
| Issue keys and types | Each board has a key (DEV), and its issues are numbered DEV-1, DEV-2… by the database, so numbers never repeat. Keys show on cards, in the issue panel, in My Tasks and in ⌘K, which also finds an issue by its exact key. `/browse/DEV-42` is the permanent link (the panel's copy-link button gives it); it opens the issue for anyone who can see it and is a plain 404 for anyone else. Changing a board's key, or moving an issue to another board, keeps its old key working. Every issue is a Task, Bug, Story, Epic or Sub-task. | `src/lib/board/keys.ts`, `src/app/(app)/browse/[key]`, `prisma/migrations/20261212120000_issue_keys_and_types` |
| Epics, sub-tasks and links | As in Jira: an Epic holds Stories, Tasks and Bugs; a Story, Task or Bug holds Sub-tasks; parent and child stay on one board. The issue panel lists an issue's sub-tasks (or an epic's issues) with progress, adds new ones inline, and picks or changes the epic or parent. Links (blocks / is blocked by, duplicates, relates to) can join issues on any board; a linked issue you can't open shows only its key, marked Restricted. Deleting an issue deletes its sub-tasks; deleting an epic keeps its issues, without the epic. | `src/lib/board/hierarchy.ts`, `src/lib/board/links.ts`, `src/components/board/IssueRelations.tsx`, `src/server/actions/issue-relations.actions.ts` |
| Move to another board | Issue panel → ⋯ → Move to another board (W5), for anyone who can open both boards: pick the board and column. The issue gets the new board's next number (DEV-42 becomes DES-7), and DEV-42 keeps opening it, in links, search, ⌘K and chat. Comments, history, links, watchers and attachments come along; its sub-tasks move with it; an epic's issues stay behind without the epic; it leaves its sprint. Page Tracker cards move only between boards of their project. | `src/server/actions/move-issue.actions.ts`, `src/lib/board/move.ts`, `src/lib/board/key-lookup.ts`, `src/components/board/MoveIssueDialog.tsx`, trigger `ticket_board_move` |
| Watchers | The creator, assignees and everyone who comments watch an issue; anyone who can see it can Watch or stop from the panel. Watchers are told in the app when the issue moves, is assigned, gets a comment, or its priority or due date changes; not the person who made the change, not someone who lost access, and several changes within 10 minutes update one unread note instead of adding more. | `src/lib/notify.ts` (`notifyTicket`) |
| Create issue | The top bar's Create button, the `C` key or ⌘K → Create issue: board, type, title, description, status, priority, assignees, labels, due date and epic in one dialog, with "Create another". Only people who can open the board can be assigned. Quick add on a column still creates with a title only. | `src/components/board/CreateIssueDialog.tsx`, `src/server/actions/ticket.actions.ts` |
| Board settings | Admins, and Managers on boards they can open: rename the board, change its key, choose Kanban or Scrum, and add, rename, reorder and delete columns. Each column is a status: what it *counts as* (Backlog, To do, In progress, In review, Done) drives reports, My Tasks, completion dates and the Page Tracker mirror, so renaming "Done" to "Shipped" breaks nothing. Deleting a column moves its issues to a column you pick; a board keeps at least one Done column. A switch turns off moving issues to Done when their GitHub pull request is merged, and a link opens the import. | `src/components/board/BoardSettingsDialog.tsx`, `src/server/actions/board.actions.ts`, `src/lib/columns.ts` |
| Board views | Each board has **Summary \| Timeline \| Backlog \| Board \| List \| Calendar \| Releases** tabs (plus Reports on Scrum boards), as in Jira. **Summary**: issues done, updated and created in the last 7 days and due in the next 7, a status donut, recent activity, priority and type breakdowns, team workload and epic progress. **Timeline**: epics with their issues as bars from start date to due date (an epic without dates spans its issues, dashed); drag a bar to move it, or its ends to change a date; arrow keys move a focused bar a day; weeks, months or quarters. **Calendar**: a month of issues by due date; drag an issue to another day to change its due date. | `src/app/(app)/board/[boardId]/summary`, `timeline`, `calendar`, `src/components/board/TimelineView.tsx`, `src/components/board/BoardCalendar.tsx`, `src/lib/board/summary.ts`, `src/lib/board/timeline.ts`, `src/lib/board/calendar.ts` |
| Releases | Jira's versions. Board managers create releases (name, start and release date, description); anyone on the board puts an issue in one from the issue panel's Release field. The Releases tab shows each release's progress (done, in progress, to do), its issues and whether it's late. Release one (optionally moving its unfinished issues to another release), unrelease, archive or delete it; deleting keeps the issues, without a release. An issue moved to another board leaves its release. | `src/server/actions/version.actions.ts`, `src/components/board/ReleasesView.tsx`, trigger `ticket_version_board` |
| Board toolbar | Search, people (click a face to see their issues), Only my issues, Recently updated (last 24 hours), and Type, Priority, Label and Epic filters, each with several choices. Group by Assignee or Epic shows swimlanes; dragging a card into another row reassigns it, or moves it to that epic. Filters only hide cards; nothing is saved. | `src/components/board/BoardToolbar.tsx`, `src/components/board/SwimlaneBoard.tsx`, `src/components/board/board-dnd.ts` |
| Issue details | **Flag** an issue (⋯ → Add flag) when it's blocked: a banner in the panel and an amber card. **Start date** next to the due date. **Time tracking**: an estimate and Log work in Jira's notation (30m, 2h, 1d = 8 hours, 1w = 5 days); time left goes down as work is logged, and anyone can delete their own entries (Admins any). **Attachments**: drop or pick files up to 10 MB each (50 per issue); images show as thumbnails; the uploader, Admins and Managers delete them. Files go straight from the browser to Cloudinary, in the company's folder; HTML and SVG are refused. **Comments**: authors edit their own (marked edited) and delete them; Admins delete any. **Clone** (⋯ → Clone) copies an issue with its fields, optionally its sub-tasks and sprint, and links the copy to the original. The Activity tab updates as changes are made. | `src/components/board/IssueExtras.tsx`, `src/server/actions/planning.actions.ts`, `src/server/actions/attachment.actions.ts`, `src/server/actions/clone.actions.ts`, `src/lib/time-tracking.ts`, `src/lib/attachments.ts` |
| Starred boards and shortcuts | Star a board from its title; starred boards come first in the sidebar. Keyboard: `?` shows every shortcut, `/` searches, `C` creates an issue, `G` then a letter goes somewhere (O overview, I all issues, M my tasks, C calendar, H chat, P people, W wiki, R reports), and in an open issue `I` assigns it to you and `M` starts a comment. ⌘K lists your recently opened issues first. | `src/components/shared/KeyboardShortcuts.tsx`, `src/lib/shortcuts`, `src/components/shared/StarredBoards.tsx`, `src/server/actions/star.actions.ts` |
| List view | List shows the board's issues as rows: key, summary, status, assignee, priority, points, sprint, due date, updated; sort by clicking a column, 50 rows at a time with Load more. Click a row to open the issue. `/issues` (sidebar: All issues) does the same across every board you can open, plus issues assigned to you on boards you can't. | `src/components/issues/IssueList.tsx`, `src/app/(app)/board/[boardId]/list`, `src/app/(app)/issues`, `src/lib/issues/query.ts` |
| Filters in the address | Search (or an exact key like DEV-42), assignee (me, unassigned, people), status, type, priority, label, sprint, board and due date (overdue, next 7 days, none). Every filter is in the URL, so a filtered view can be shared, bookmarked and reloaded; the server reads it again and always adds the viewer's board access on top. | `src/lib/issues/filters.ts`, `src/components/issues/FilterBar.tsx` |
| Saved filters | Save the current filters with a name, privately or shared with the team. Shared filters show to everyone who can open the board (on `/issues`: everyone in the company). Up to 50 per person; only the owner (or an Admin, for shared ones) deletes them. | `src/server/actions/filter.actions.ts`, `src/components/issues/SavedFilters.tsx` |
| Bulk edit | Select up to 100 issues (shift-click for a range) and change status, assignee, priority, labels, sprint or story points at once. If any selected issue isn't one you can open, nothing changes. Issues mirrored from Page Tracker keep their status, assignee and priority (they are skipped and listed). Each issue gets its own activity entry, and watchers hear about status, assignee and priority changes. | `src/server/actions/bulk.actions.ts`, `src/components/issues/BulkBar.tsx` |
| CSV export | Export CSV downloads what the current filters show (up to 5,000 rows, in the list's order), opening cleanly in Excel. Text that a spreadsheet would run as a formula is kept as text. 10 exports a minute per person. | `src/app/api/issues/export/route.ts`, `src/lib/issues/csv.ts` |
| Scrum boards and sprints | Board settings → Way of working: Kanban or Scrum, and a default sprint length. A Scrum board shows only the running sprint, with its dates, days left and goal; without one it points to the backlog. In the Backlog tab, board managers create, start, edit, complete and delete sprints; anyone on the board drags issues to rank them or to plan them into a sprint (or uses the row's Move to menu). One sprint runs at a time. Completing a sprint keeps done issues in it and moves the rest to the backlog, a future sprint or a new one. Epics span sprints and sub-tasks follow their parent. Quick add on a Scrum board puts the issue in the running sprint. Kanban boards' Backlog tab ranks open issues. | `src/server/actions/sprint.actions.ts`, `src/components/sprints`, `src/lib/sprints` |
| Import from Jira and Trello | `/import` (Admin → Import, or Board settings), for Admins and Managers of the board. Jira: a CSV export (all fields); Trello: a board's JSON export. The file is read in the browser; a preview shows what's in it, maps each status or list to a column and each name to a member (matched by name or email), then imports in batches of 50. Kept: type, epic and sub-task hierarchy, priority, assignee, labels, due date, story points, created date, and comments (with the original author and date in the text). Trello checklists are added to the description; archived cards are left out. Each issue remembers where it came from, so importing the same file again skips what's already in. Nobody is notified; one audit entry records the import. | `src/lib/import`, `src/server/actions/import.actions.ts`, `src/app/(app)/import` |
| GitHub pull requests | Admin → GitHub → Connect installs the IFlow GitHub App on a GitHub account or organization (like Jira's and Slack's GitHub apps). Pull requests, branches and commits that mention an issue key (DEV-42) in the title, branch name or message show in the issue panel's Development section, with the pull request's state; cards and list rows show a pull-request count. A merged pull request moves its issues to Done (each board can turn this off). Commits can say `DEV-42 #comment text` or `DEV-42 #done` (or any column name), run as the IFlow member whose confirmed email made the commit. PR opened, merged and closed are posted in the project's chat channels. Create branch copies a branch name (`dev-42-fix-login`) or the `git checkout -b` command. Read-only on GitHub; code is never read. Setup: [GITHUB.md](GITHUB.md). | `src/lib/github-app`, `src/app/api/github`, `src/components/board/DevelopmentPanel.tsx`, `src/app/(app)/admin/GithubCard.tsx` |
| Story points | On every issue, in the issue panel (0-1000) and as a badge on cards and backlog rows. | `src/components/board/PlanningFields.tsx` |
| Sprint reports | Reports tab on Scrum boards: for the active or a completed sprint, the burndown (story points or issues left each day, in the company's time zone, against a straight guideline) with committed, completed, scope change and work left; and velocity (committed vs completed for the last 7 sprints, with a recent average). Each chart has a table view. Every change to a running sprint's work is recorded as it happens (issues added or removed, estimates changed, issues finished or reopened). | `src/app/(app)/board/[boardId]/reports`, `src/lib/sprints/charts.ts`, `src/lib/sprints/record.ts` |
| My Tasks | Everything assigned to you, grouped by status, board or due date. | `src/app/(app)/my-tasks` |
| Overview | Workspace dashboard: open/in-progress/done trends, focus list, most-active podium. | `src/app/(app)/overview` |
| Reports | Issues completed per person over time, average time to complete, open work per person, and expense burn. | `src/app/(app)/reports` |
| Notifications | In-app notifications (no email yet) when you're assigned a board issue or Page Tracker work, @mentioned, asked to review, when an issue you watch changes, and for bugs and meetings; toasts for new ones (not for watched-issue changes). The bell checks every 30 seconds. | `src/components/shared/NotificationBell.tsx`, `src/lib/notify.ts` |

## Page Tracker

Tracks delivery page by page (websites, apps): each page has Design, Development and Testing work items with an
owner and a reviewer; submissions, reviews (approve / request changes), comments, test cases with pass/fail, bugs with
severity, and an audit trail. A work item can also be shown on a Kanban board ("Also show on Kanban board" when
creating it): its owner can drag that card between To do and In progress, and it stays in sync. Pages and bugs aren't
shown on boards. Code: `src/lib/page-tracker`,
`src/app/(app)/page-tracker`, `src/components/page-tracker`.

## Meetings

Connect the workspace's Google account once (Admin). Meetings scheduled in IFlow are created in Google Calendar with a
Meet link; recurring series support moving or cancelling one occurrence; attendance is read
from Google Meet (who joined each call, when, and for how long; Google keeps these records for 30 days). Other
events on the connected calendar (next 30 days) appear only as "Busy" time slots: their titles, people and links
never leave the server, because the calendar may be someone's own. One Google connection per workspace. Code: `src/lib/meetings`, `src/app/(app)/meetings`.

## Chat (2.0)

Slack-style team chat inside the workspace, tied to the issues. Code: `src/app/(app)/chat`, `src/components/chat`,
`src/server/actions/chat.actions.ts`, `src/lib/chat`.

| Feature | What it does | Who |
| --- | --- | --- |
| Channels | `#general` (everyone, made automatically) plus any number of channels. **Public** channels can be found and joined by anyone in the company; **private** ones are seen only by their members, and look like they don't exist to everyone else (even in search). Topic, rename and archive; the creator or an Admin manages a channel. | everyone |
| Direct messages | One-to-one or a small group (up to 8 people), and notes to yourself. Only the people in a DM can read it: Admins can't. | everyone |
| Threads | Reply to any message in a side pane; the conversation shows the reply count, who replied and when. People in a thread are notified of new replies. | everyone |
| Mentions and reactions | `@username` (type @ or press the @ button) notifies the person if they can read the conversation; `@channel` or `@everyone` notifies every member of a channel (10 times an hour per person). Press a mention or an author's name to open a direct message. 24 reactions, toggled per person. Edit and delete your own messages; a channel's manager can delete any. | everyone |
| Writing | Bold, italic, strikethrough, code, lists and quotes from buttons, Ctrl+B / I / E or typed marks (`*bold*`, `_italic_`, `~strike~`, `` `code` ``, ` ``` `), an emoji picker, and links that open. Arrow up in the empty box edits your last message. Code: `src/lib/chat/format.ts`. | everyone |
| Catching up | A "New" line above what you haven't read, Jump to latest, Mark unread from here, Copy text and Copy link. | everyone |
| Images | Paste, drop or attach images. The box shows them as pictures with × to remove, here and in every field that takes screenshots (issue descriptions and comments, Create issue, Page Tracker). They are stored as markdown in the text (`src/lib/image-text.ts`). | everyone |
| Issue previews | An issue key in a message (`DEV-42`) shows the issue's title, type and status to readers who can open it, and nothing to readers who can't. | everyone |
| Message → issue | "Create issue from message" opens Create with the message as title and description, and records the new issue in the message's thread. | everyone |
| Issue updates in a channel | A channel can follow a project: new issues and status changes from its boards are posted there. A reader who can't open an issue sees only its key, marked restricted. | channel manager |
| Live updates | Through the realtime service: messages, reactions and typing appear at once, a DM shows a toast, and unread conversations are marked in the sidebar and the Chat badge. Without the service, chat still works by a light check every few seconds. | everyone |
| Search | ⌘K finds messages in conversations the person can read, next to issues, people, docs and Page Tracker. | everyone |

## Docs

One place per project for everything written down (called Wiki until December 2026; `/wiki` links still work). Documents
form a tree: any document can sit under another, up to 8 deep. They are in the sidebar and in every board's **Docs** tab
(the boards of one project share the same documents).

| Feature | What it does | Who |
|---|---|---|
| Pages | Written in IFlow and edited live by several people (cursors, presence) through the realtime service; saved automatically. Without the service, a page still works for one editor at a time. | everyone |
| Editor | Headings, lists, checklists, tables, images (paste, drop or upload), info/success/warning/danger boxes, quotes, code, links, highlight, alignment. Type `/` to insert. "On this page" lists the headings on wide screens. | everyone |
| Templates | Meeting notes, product requirements, how-to guide, decision record, retrospective, project plan (`src/lib/docs/templates.ts`). | everyone |
| Google and Microsoft 365 | Added by web address: the document stays there and keeps its own sharing. Google Docs, Sheets and Slides show Google's preview. IFlow has no access to anyone's Drive or OneDrive. | everyone |
| Word import | A .docx becomes an editable page. It is read in the browser; its pictures are uploaded like any other image. | everyone |
| Files | Word, Excel, PowerPoint, PDF, images… up to 10 MB, stored in Cloudinary like issue attachments. An uploaded .docx can be turned into a page. | everyone |
| Download | As a file Word and Google Docs open (HTML in a `.doc`), or print / save as PDF. | everyone |
| Version history | The page as it was before each round of edits (at most one per 10 minutes, the last 30), with restore. | everyone |
| Delete | Documents under a deleted one move up a level. | who added it, Admin, Manager |

Documents are rows of `Notebook`; `kind` is `PAGE`, `LINK` or `FILE`. A page's allowed content is defined once, in
`src/components/docs/extensions.ts`. When it gains something new, tabs still open on the older version drop that content
from a page they have open, so people should reload after such a release.
Code: `src/app/(app)/docs`, `src/components/docs`, `src/lib/docs`, `src/server/actions/doc.actions.ts`,
`services/realtime`, [REALTIME.md](REALTIME.md).

## Help, docs and releases

IFlow's own docs explain every part of it to the people who use it. They are public, at `/help` (`/docs` is the Docs
tool). The **?** button in the top bar has the guide for the page someone is on, the docs, What's new, the keyboard
shortcuts and a link to ask a question; guides open in a new tab. Ctrl K finds guides too.

| Part | Where |
|---|---|
| List of guides, their order, search words and the in-app pages they are about | `src/lib/help/articles.ts` |
| Text of each guide, in a few simple marks | `src/content/help/<slug>.md`, marks in `src/lib/help/markdown.ts` |
| Pictures, taken from the demo company | `public/site/help`, `scripts/site-videos/pictures.mjs` |
| Search, in the visitor's browser | `src/lib/help/search.ts`, `src/components/site/help/HelpSearch.tsx` |
| Releases: new, better and fixed, each with its guide | `src/lib/releases.ts`, shown by `src/components/shared/WhatsNew.tsx` in the app and `/whats-new` on the website |

A yellow dot on Help means there is a release with something new that hasn't been opened in this browser. When a feature
changes, change its guide in the same commit.

**Windows button**: in a browser on Windows the top bar offers IFlow for Windows, with the download. It can be hidden
for good, and never shows inside the app (`src/components/shared/WindowsAppButton.tsx`).

## Look

The app, the website and the sign-in pages share one look: a deep petrol frame, a white sheet to work on, a yellow
marker for "look here", and small hand-drawn pictures in page titles and empty pages. Six themes (light, dark, ocean,
dracula, monokai, onedark) from the sun or moon button in the top bar. Colours, fonts and rules:
[revamp/look-v3.md](revamp/look-v3.md).

## Sidebar

Everyday pages first, then the boards (starred on top, the first six, "Show all" for the rest), then Work, Team and
Engineering, which fold. **Recent** lists the last issues opened in this browser. **Customize sidebar** moves pages
under More. Folded sections, hidden pages and the narrow width are kept in the `iflow_nav` cookie, per browser.

Code: `src/components/shared/Sidebar.tsx`, `CustomizeSidebar.tsx`, `nav-config.ts`, `src/lib/nav-prefs.ts`.

## Teams

Named groups of people, in the sidebar under Team. A team page shows its people and every open issue assigned to them, as
far as the reader may open those issues. Being in a team gives no access to anything.

| Action | Who |
|---|---|
| Create a team | everyone |
| Join | everyone, if the team is open to the workspace; otherwise a member adds people |
| Edit, add people | the team's members, its creator, Admin, Manager |
| Remove others, delete the team | its creator, Admin, Manager |

Code: `src/app/(app)/teams`, `src/components/teams`, `src/lib/teams.ts`, `src/server/actions/team.actions.ts`.

## More

- **Environments**: per-project environment variables, encrypted at rest (AES-256-GCM), with separate read and write access lists. People only see the environments they are on; Admins see all.
- **Expenses**: shared team costs with splits. Admins and Managers see all of them; Members see the ones they paid for or have a share in (`src/lib/authz/expenses.ts`).
- **GitHub overview**: recent commits, contributors and languages for a project's public repository (separate from the GitHub App above, which links work to issues).
- **Calendar**: tickets by due date on a calendar, across boards (each board also has its own Calendar tab).
- **Deployments**: health of the IFlow deployment itself (Vercel/Railway). Visible only to IFlow staff.

## Website and staff console

- **Marketing website** (`src/app/(marketing)`): home, product, pricing, security, contact (stores a sales lead and
  emails `SALES_EMAIL`), terms, privacy. Signed-in people see the same home page with "Welcome back" on top: their workspace,
  shortcuts and next issues (`src/components/site/WelcomeBack.tsx`). The product clips are recordings of the app
  with a fictional company (`scripts/site-videos/README.md`).
  Plans and prices live in `src/lib/marketing/content.ts` (prices are placeholders: set them before launch).
- **IFlow staff console** (`/platform`): all workspaces with plan, status, seats and activity; create a workspace and
  invite its admin; change plan, status (trial / active / suspended / closed), seat limit and trial end; invite a new
  admin; read the audit log; see website sales leads; delete a workspace with a 30-day wait (closed at once, deleted
  for good by the daily clean-up or with Delete now, cancellable until then). Only for users with `isPlatformAdmin` (set by script, never
  from the app). See [OPERATIONS.md](OPERATIONS.md).

## Not in v1 (see ROADMAP.md)

Billing and automatic trial expiry, SSO (Google Workspace / Microsoft 365), one person in several workspaces, live board updates over
WebSockets (boards refresh by a light 10-second check today), email notification digests.
