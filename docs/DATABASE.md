# Database

PostgreSQL through Prisma 5. Any PostgreSQL host works; [DEPLOYMENT.md](DEPLOYMENT.md) explains the recommended
setup. Two connection strings:

- `DATABASE_URL`: the pooled connection the app uses. Add `?pgbouncer=true` when it goes through PgBouncer or a
  pooler in transaction mode.
- `DIRECT_URL`: a direct connection, used only by `prisma migrate`.

## Model map

**Platform data.** Not owned by any company. Only sign-in, sign-up and staff code can read or write it; the
company-scoped client refuses it.

| Model | Purpose |
| --- | --- |
| `Organization` | One customer company: name, slug, plan, status, seat limit, trial end, timezone |
| `AuthToken` | One-time email-confirmation and password-reset tokens (stored hashed) |
| `SalesLead` | Contact-form submissions from the website |
| `DeletedWorkspace` | One row per workspace deleted for good: its old id, name and handle, row counts, and which staff member scheduled and deleted it (`src/server/platform/purge.ts`) |
| `realtime_doc_store` | Left over from the old Supabase wiki sync. v1 doesn't use it. Drop it in a later migration once you've checked it holds nothing you need. |

**Company data.** Every row has an `organizationId`.

| Area | Models |
| --- | --- |
| People and access | `User`, `Invitation`, `AuditLog` |
| Work | `Project`, `Board` (Kanban or Scrum), `Column`, `Ticket` (story points, sprint, backlog rank), `TicketAssignee`, `Label`, `Comment`, `ActivityLog`, `Notification`, `Sprint`, `SprintEvent` (changes to a running sprint's work, for the burndown), `SavedFilter`, `TicketKeyAlias` (keys an issue had on boards it was moved off, so they keep working), `Version` (a board's releases), `WorkLog` (time logged on an issue), `Attachment` (a file on an issue; the bytes are in Cloudinary), `BoardStar` (a person's starred boards) |
| GitHub | `GithubInstallation` (a company's connected GitHub account), `GithubItem` (a pull request, branch or commit that mentions issue keys), `GithubItemIssue` (which issues it mentions) |
| Docs | `Notebook` (page, link or file; `parentId` makes the tree): a page's HTML copy in `content`, live-editing state in `ydoc`; `DocVersion`: earlier versions of a page |
| Teams | `Team`, `TeamMember` |
| Page Tracker | `TrackerPage`, `WorkItem`, `WorkItemSubmission`, `WorkItemReview`, `WorkItemComment`, `TestCase`, `TrackerBug`, `TrackerAudit` |
| Meetings | `GoogleConnection` (one per company), `Meeting`, `MeetingAttendee`, `MeetingException` |
| Chat | `Channel` (public, private or DM; optional project for issue updates), `ChannelMember` (with `lastReadAt` for unread), `Message` (threads by `parentId`; `ISSUE_EVENT` rows for issue updates), `MessageReaction` |
| Branding | `OrganizationLogo` (one per company: the image bytes), plus `Organization.logoVersion` and `brandColor` |
| Other | `Environment`, `EnvironmentVariable`, `Expense`, `ExpenseSplit` |

Implicit many-to-many tables: `_BoardAccess` (who can open a board), `_TicketLabels`, `_EnvironmentAccess` (read),
`_EnvironmentWriteAccess`.

## Conventions

- **IDs** are cuids (text). The two seeded companies use readable ids (`org_imaginum`, `org_acme_demo`).
- **Company column.** `organizationId` defaults to `current_setting('app.org_id')`, so an insert without a company
  fails instead of landing somewhere by accident. It references `Organization` with `ON DELETE CASCADE`, so deleting
  an organization deletes all of its data. See [MULTI_TENANCY.md](MULTI_TENANCY.md).
- **Uniqueness.** Email and username are unique across IFlow, because one account belongs to one company. Project and
  board slugs and label names are unique *per company*: `@@unique([organizationId, slug])` and
  `@@unique([organizationId, name])`.
- **Secrets at rest.** Invitation, email and reset tokens are stored as SHA-256 hashes; the raw token exists only in
  the link that was sent. Environment variable values and the Google refresh token are encrypted with AES-256-GCM
  using `ENCRYPTION_KEY`. Passwords use bcrypt.
- **Column meaning.** `Column.category` (`BACKLOG`, `TODO`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`) drives reports,
  My Tasks and `Ticket.completedAt`, so a column's name is free text.
- **Issue keys.** `Board.key` (unique per company, `^[A-Z][A-Z0-9]{1,9}$`, checked by the database) and
  `Ticket.number` (unique per board) make the key people see, DEV-42; the key itself is never stored. Two triggers
  own both numbers, so every insert path gets them: `board_key` picks a key from the name when a board is created
  without one, and `ticket_number` takes the next number from `Board.ticketCounter` under the board's row lock.
  `Board.previousKeys` keeps old keys reserved so their links still resolve. The key rules exist twice, in SQL and in
  `src/lib/board/keys.ts`; `scripts/db/verify-issue-keys.ts` checks they agree.

## Migrations

| Migration | What it does |
| --- | --- |
| `20260720185424_init` | Original schema |
| `20260921120000_add_assignees_notifications` | Several assignees per ticket; notifications |
| `20261001000000_catch_up_db_push` | Objects production created with `prisma db push` and never wrote as migrations (projects, environments, expenses, wiki, access lists, the MANAGER role). Every statement is idempotent: a no-op on production, and it builds them on a fresh database. |
| `20261105120000_add_page_tracker` | Page Tracker |
| `20261106120000_add_meetings` | Meetings and the Google connection |
| `20261207120000_multi_tenant_v1` | **v1.** Adds organizations and `organizationId` everywhere; existing rows go to "Imaginum" (`org_imaginum`). Moves emails onto `User` (lowercased; on duplicates the first account keeps the address) and lowercases usernames. Guesses column meanings from their names. Makes uniques per company. Adds invitations, audit log, auth tokens, sales leads and session versions. |
| `20261207120100_tenant_guards` | Triggers that refuse links between rows of different companies (generated by `scripts/db/tenant-guards.ts`) |
| `20261212120000_issue_keys_and_types` | **M1 (work flow W1).** Board keys and per-board issue numbers with their triggers, issue types, and the activity types W1-W5 need. Backfills keys from board names (oldest board keeps the plain key), numbers existing tickets 1, 2, 3… per board by creation time, and makes tickets labelled "Bug" the Bug type. Adds no relation, so the tenant guards are unchanged. |
| `20261213120000_hierarchy_links_watchers` | **M2 (work flow W2).** `Ticket.parentId` (epics and sub-tasks; the hierarchy rules are in `src/lib/board/hierarchy.ts`), `TicketLink` (one row per pair and type, see `src/lib/board/links.ts`) and `TicketWatcher`. Checks that an issue is never its own parent or linked to itself. Backfills watchers: each issue's creator, assignees and commenters (active people only). Adds the tenant guards for the new relations. |
| `20261218120000_jira_basics` | **Jira basics.** `Ticket.startDate`, `flagged`, `estimateMinutes` / `remainingMinutes` and `fixVersionId`; `Comment.editedAt`; `Version` (name unique per board; status Unreleased, Released or Archived), `WorkLog`, `Attachment` and `BoardStar`; eight new activity types. Trigger `ticket_version_board` refuses an issue in a release of another board (moving an issue to another board clears its release). Adds the tenant guards for every new relation. Additive only: new columns are nullable or default to false, and it creates no rows. |
| `20261216120000_moves_imports_github` | **Work flow W5, imports, GitHub, admin tools.** `TicketKeyAlias`; trigger `ticket_board_move` (an issue moved to another board gets that board's next number and the bottom of its backlog, and its old key is kept as an alias). `Ticket.importedFrom` (unique per company: re-importing skips). `Board.githubMoveOnMerge`; `GithubInstallation`, `GithubItem`, `GithubItemIssue`. `ActivityLog.userId` becomes optional with `via` (changes made by GitHub). `Organization.memberBoardAccess` / `managerBoardAccess` (default board access), `deletionScheduledAt` / `statusBeforeDeletion`, and the platform table `DeletedWorkspace`. Adds the tenant guards for every new relation. Creates no rows; every default keeps today's behaviour (everyone gets every board, merges move issues to Done once GitHub is connected). |
| `20261215120000_lists_backlog_sprints` | **Work flow W3 + W4.** `Board.type` (KANBAN / SCRUM) and `sprintLengthDays` (1-60); `Ticket.sprintId`, `storyPoints` (0-1000) and `rank`; `Sprint`, `SprintEvent`, `SavedFilter`. Existing issues are ranked oldest first per board; trigger `ticket_rank` puts a new issue at the bottom of its board's backlog (it runs after `ticket_number`, under the same board lock). The database also keeps: an issue's sprint is a sprint of its own board (`ticket_sprint_board`), at most one active sprint per board (`sprint_one_active`), an active sprint has dates and ends after it starts, and name/goal/filter lengths. Adds the index `Ticket(columnId, order, id)` for deep Done pages, and the tenant guards for every new relation. Creates no rows: every board stays Kanban. |
| `20261214120000_chat_and_branding` | **Version 2.0 chat and branding.** `Channel`, `ChannelMember`, `Message`, `MessageReaction`, `OrganizationLogo`, and `Organization.logoVersion` / `brandColor`. The database itself checks: channel names (lowercase, 1-40 characters) and DM shape, message length, a message isn't its own parent, reaction size, logo type (PNG/JPEG/WebP) and size (512 KB), and the colour format. Adds the tenant guards for every new relation. Creates no rows: `#general` is made the first time someone opens Chat. |
| `20261225120000_tools_and_access` | **Tools and access.** `Organization.toolsOff` / `memberToolsOff` / `managerToolsOff` and `User.toolsOn` / `toolsOff`: which tools an admin turned off (or on for one person), as lists of the keys in `src/lib/tools.ts`. All start empty, so everyone keeps every tool. Apply it before deploying the code that reads it: the sign-in check selects these columns. |

The pre-v1 migrations together produce exactly the schema of the last pre-v1 release (commit `e22e62c`). This was
checked with `prisma migrate diff`.

**Workflow**

- Development: edit `prisma/schema.prisma`, run `pnpm prisma migrate dev --name <change>`, and commit the migration
  folder with the code.
- Production: run `pnpm db:deploy` (`prisma migrate deploy`) for each release that has migrations.
- Never run `prisma db push` against production. That is how the catch-up migration became necessary.
- Adding a relation between company tables? Generate a new guard migration (see [MULTI_TENANCY.md](MULTI_TENANCY.md)).
  `pnpm test` fails until the triggers match the schema.

## Development data

`pnpm db:seed` creates two companies so that separation is easy to see and test:

- **Imaginum**, on the Business plan, with the original team's accounts.
- **Acme Demo**, on the Team plan, with two accounts that use `@acme.test` emails.

Each company gets projects, boards and tickets. All seeded accounts share one temporary password, defined in
`prisma/seed.ts`, and must change it at first sign-in. The seed:

- refuses to run when `NODE_ENV=production`, unless `SEED_ALLOW_PRODUCTION=1`;
- never resets the password of an account that already exists.

`pnpm db:verify-tenancy` then runs end-to-end isolation checks against that database. It needs the two seeded
companies, or you can pass two organization ids as arguments.
