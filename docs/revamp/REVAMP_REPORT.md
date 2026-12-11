# Revamp report (Phase 10)

Date: 2026-12-09 · Branch `v1-saas` · All changes are **uncommitted in the working tree** (nothing committed or
deployed). Companion docs: [ASSESSMENT.md](ASSESSMENT.md), [ROADMAP.md](ROADMAP.md),
[INFRASTRUCTURE_COSTS.md](INFRASTRUCTURE_COSTS.md).

## How the work was run

- Team lead plus three specialised agents: **frontend-ux** (Agent 1), **backend-arch** (Agent 2), **qa-security**
  (Agent 3). Each agent owned a disjoint set of files; shared files (`board/[boardId]/page.tsx`, `(app)/layout.tsx`)
  were handed over explicitly. Agents were re-created twice after usage-limit interruptions, each time with a written
  hand-over of what was done and accepted.
- Every change was checked by `tsc` and the unit suite, and important changes were verified **live** by qa-security
  against a disposable local Postgres (embedded-postgres 17 in a scratch folder, never a real database) with the app
  running and a headless browser (playwright-core driving the installed Edge).

## 1. What was analysed

Every page and component, all server actions and API routes, the Prisma schema and migrations, auth and session
handling, the tenancy layers, uploads, email, Google, encryption, the realtime service, and deployment docs. See
[ASSESSMENT.md](ASSESSMENT.md).

## 2-4. What was improved, where, and by whom

Distinction used below: **Fixed/Improved** = existing functionality made correct or better · **New** = functionality
that didn't exist before · nothing listed here is a new product module.

### Security and data integrity (backend-arch, verified by qa-security)

| Item | Type | Main files | Verified |
| --- | --- | --- | --- |
| Board access enforced on the server (pages, ticket API, every ticket/comment/assignee/label/column action, sidebar, search, calendar, reports, people, profile, overview); Admins bypass, Managers follow lists; assignees keep their own tickets; creation paths fill access lists | Fixed | `src/lib/authz/*`, `src/lib/queries.ts`, `src/server/actions/{ticket,comment,assignee,board}.actions.ts`, page data files | Live: 58/58 authz probe |
| Board-access backfill script (dry run by default, add-only, idempotent) | New (ops) | `scripts/db/backfill-board-access.ts` | On scratch DB |
| Company Admins can't reset, demote, deactivate, re-scope or re-email IFlow staff | Fixed | `src/lib/authz/staff*.ts`, `user.actions.ts`, `user.boards.ts`, `meeting.actions.ts` | Live |
| Mentions and assignment only reach people who can see the board; inactive users can't be assigned | Fixed | `comment.actions.ts`, `ticket.actions.ts`, `assignee.actions.ts` | Live |
| Deployments data and page for IFlow staff only; no mock data in production | Fixed | `deployments.actions.ts`, `deployments/page.tsx` | Live |
| Environment variables: cross-environment delete hole closed, validation, 300-var transactional import; encryption v2 (~1000× faster, values bound to their row), still reads v1; re-encrypt script | Fixed + New (ops) | `src/lib/encryption.ts`, `environment.actions.ts`, `scripts/db/reencrypt-secrets.ts` | Live + round-trip on scratch DB |
| Wiki: delete limited to creator/Admin/Manager; server decides when to reset live state; size cap; generic errors | Fixed | `wiki.actions.ts` | Live |
| Login: only failures count, per identifier+network; trusted client IP; open redirect closed; email links never built from the Host header in production; sessions end on deactivation; fail-open window capped at 5 min | Fixed | `src/lib/{auth,rate-limit,safe-redirect,app-url}.ts` | Live |
| Realtime: connections re-validated after ticket expiry (deactivated users cut off), 4 MB message cap, DB TLS verified, structured logs | Fixed | `services/realtime/src/*` | Unit tests (5/5) |
| Shared id validation on server-action inputs; project cookie hardened; last project can't be deleted | Fixed | `src/lib/validators`, several actions | Unit + live |
| Seat-limit and last-admin checks under a row lock; column reorder in one transaction | Fixed | `src/lib/seats.ts`, `invite.actions.ts`, `user.actions.ts`, `board.actions.ts` | Live |
| Overdue sweep moved off page load into an explicit, access-checked, race-safe action (by column category, company timezone, skips Page Tracker, logged) | Fixed | `src/lib/board/overdue.ts`, `board.actions.ts` | Unit |
| Tenancy check extended to transactions, groupBy/aggregate, nested include | Improved (test) | `scripts/db/verify-tenancy.ts`, `scripts/qa/tenant-scope-tx.ts` | Live |
| Login race closed: a failure slot is reserved before the password check and returned on success, so 30 parallel wrong guesses reach the check exactly 10 times; refused attempts don't count towards the per-account limit | Fixed | `src/lib/login-limit.ts`, `rate-limit.ts`, `auth.ts` | Live: 10 of 30, 3 runs |
| Ticket links: a ticket opens on its board if you can see the board, otherwise in My Tasks (assignees); every list uses the server's link | Fixed | `src/lib/authz/board-policy.ts`, search, ticket API, page data files | Live |
| Environment actions return readable errors instead of crashing; the old throwing versions removed | Fixed | `environment.actions.ts` | Live: authz probe 63/63 |
| Structured JSON logging with secret redaction for sign-in limits, access refusals, staff console, realtime tokens and Upstash outages (previously silent); every `console.error` in server actions, API routes and `src/lib` moved to it (stable event names, ids only, Prisma call arguments stripped, up to 5 repo-relative stack frames) | New | `src/lib/log.ts`, 18 action/route files, 8 `src/lib` files | Unit |
| Email fallback no longer writes recipients and full messages (including sign-in and reset links) to production logs when the email key is missing; only the email type is logged. Pre-existing account-takeover risk | Fixed | `src/lib/email/send.ts`, `templates.ts` | Unit (3) + `email-prod-fallback.mts` 10/10 |
| Page Tracker ticket links built on the server (board, My Tasks, or no link and no board/column name); mirror tickets can't be created on boards the user can't open | Fixed | `src/lib/authz/board-policy.ts`, `page-tracker/queries.ts`, `tracker-*.actions.ts` | Live: unique-name leak test, 4 roles (e2e-round5) |
| Environment list sends no variable count, creator or member list for environments the viewer can't access (and no internal ids to anyone) | Fixed | `src/lib/environments/list-view.ts`, `environment.actions.ts` | Unit + live payload check (e2e-round5) |
| `/api/health` reports version; rate-limit, email and realtime status only with `x-health-token` (constant-time, 16+ characters) | Improved | `api/health/route.ts`, `src/lib/health.ts` | Unit (2) |
| Expired-token clean-up script (dry run by default, per company) | New (ops) | `scripts/db/purge-expired-tokens.ts` | QA_PURGE |

### Performance (backend-arch + frontend-ux)

| Item | Type | Main files |
| --- | --- | --- |
| Done columns load 30 cards at a time with "Show more"; drop position is correct in partly loaded columns | Improved | `src/lib/board/{tickets,cursor,ordering}.ts`, `board-paging.ts`, `ColumnContainer.tsx` |
| Ticket API capped (newest 100 comments / 50 activity, with totals), with "Load older" paging past the cap | Improved | `api/tickets/[ticketId]/route.ts`, `src/lib/board/cursor.ts`, `TicketPanel.tsx` |
| Board fingerprint 4 → 2 queries | Improved | `board.actions.ts` |
| Dashboards aggregated on the server by `completedAt` in company days (was up to 2,000 rows in the browser, keyed on `updatedAt`); average cycle time and days in progress skip impossible durations (were shown negative) | Fixed | `src/lib/dashboard/*`, overview/reports/profile/people `page.tsx` |
| GitHub page loads everything through a cached server proxy (public repositories only); the browser no longer calls GitHub's API; invented activity numbers removed | New (server) + Fixed | `src/lib/github.ts`, `github.actions.ts`, `GithubTracker.tsx` |
| Deployment polling only for staff, paused in hidden tabs | Fixed | `DeploymentIndicator.tsx`, `use-visible-interval.ts` |
| Board cards memoised, per-card saving state, no layout animation fighting drag | Improved | `TicketCard.tsx`, `saving-store.ts` |

### UI/UX and accessibility (frontend-ux)

| Item | Type | Main files |
| --- | --- | --- |
| **Kanban drag-and-drop works again** (two bugs: drag never started; drop never saved). Touch long-press and keyboard dragging added (arrows move within and across columns, announcements say where the card will land); stable drag id so screen-reader instructions survive page loads | Fixed | `TicketCard.tsx`, `BoardCanvas.tsx`, `board-dnd.ts`, `board-keyboard.ts` |
| Kit: Sheet, Menu, Popover, ChartTable; overlay hook (focus trap, top-most Escape, focus return, scroll lock); Field labels/errors linked; visible focus ring; radiogroup Segmented | New/Improved | `src/components/ui/*` |
| Ticket panel: Escape/focus, failed edits roll back, shareable `?ticket=` links + Copy link, assignee picker limited to board members, "Load older" comments and activity | Improved | `TicketPanel.tsx`, `BoardPageClient.tsx` |
| Assignees without board access open their tickets from My Tasks (status, labels and assignees read-only, with an explanation; commenting works) instead of a 404 | Fixed | `MyTasksClient.tsx`, `TicketPanel.tsx`, `ViewerContext.tsx` |
| Environment screens show the server's error and keep the form open | Fixed | `EnvironmentsClient.tsx`, `EnvironmentDetailClient.tsx` |
| All dark themes get dark variants and native controls; one theme provider; toasts follow theme; marketing keeps its brand theme; reduced motion | Fixed | `tailwind.config.ts`, `globals.css`, `Providers.tsx` |
| Wiki save states with Retry; flush on leave | Fixed | `WikiEditor.tsx` |
| Mobile sidebar drawer renders once, inert when closed; six hand-rolled dropdowns replaced with keyboard-accessible menus | Fixed | `Sidebar.tsx`, `TopNav.tsx`, `ProjectSwitcher.tsx`, `ThemeToggle.tsx`, `NotificationBell.tsx`, `PeopleClient.tsx` |
| In-app error boundary, styled global error, skip link; forced 1.4 s splash removed; create-first-project form; correct role labels; board name in top bar; no native `confirm()` | Fixed | `(app)/error.tsx`, `global-error.tsx`, `(app)/layout.tsx`, `TopNav.tsx`, `CreateFirstProjectForm.tsx` |
| ⌘K searches tickets, people, wiki, tracker (filtered by board access), combobox a11y | Improved | `CommandPalette.tsx`, `search.actions.ts` |
| Dashboards: Overview (2 series, legend, table view, polarity), Reports (team totals, top 8 + Other, table), Calendar (readable chips, validated palette, "+N more") | Improved | `OverviewDashboard.tsx`, `ReportsClient.tsx`, `CalendarClient.tsx`, `chart-colors.ts` |
| Design tokens: px type scale with 11 px floor, tertiary/danger/warning/success text ≥ 4.5:1 per theme, z-index scale, chart series per theme; ~890 class migrations | Improved | `tailwind.config.ts`, `globals.css`, most components |
| Contrast fixes from the visual pass: avatar initials pick black or white (≥ 4.58:1 on any colour); status labels, demo banner, calendar outside-month days on text tokens; marketing-only link colour (5.9:1) and button fill (white text 5.47:1, hover 4.87:1), app colours unchanged | Fixed | `avatar-text.ts`, `Avatar.tsx` + 11 initials circles, `globals.css`, `(marketing)/layout.tsx` |
| Staff console on phones: header on one line; tables that scroll sideways show an edge shadow | Fixed | `platform/layout.tsx`, `globals.css` |
| Pricing page: price no longer overlaps the seats line (pre-existing); cards share row heights so prices, seats and buttons line up; mini-calendar outside-month days and the Staff badge pass contrast | Fixed | `(marketing)/pricing/page.tsx`, `CalendarClient.tsx`, `platform/layout.tsx` |
| Intermittent hydration mismatch on the board fixed at the root: relative times and the online count read a hydration-safe clock (server time while hydrating, then live, ticking each minute) | Fixed | `src/components/shared/clock.tsx`, `RelativeTime.tsx`, `TicketCard.tsx`, `BoardPageClient.tsx` |
| Board card comment count updates as soon as a comment is posted | Improved | `TicketPanel.tsx`, `BoardCanvas.tsx`, `BoardPageClient.tsx` |
| Page Tracker and Environments show neutral "Linked ticket (no access)" / "Restricted" states | Improved | `PageDetailClient.tsx`, `WorkItemDrawer.tsx`, `EnvironmentsClient.tsx` |

### Docs (lead)

`docs/revamp/*` (new); `FEATURES.md` (board access, Deployments, corrected the claim that Kanban tickets have image
attachments: they don't); `ENVIRONMENT.md` (`ENCRYPTION_LEGACY_FALLBACK`, `GITHUB_TOKEN`, realtime options, pool
params, Upstash required); `DEPLOYMENT.md` (Vercel Pro, one-time data steps, DB TLS); `OPERATIONS.md` (how to run the
two one-time scripts, routine token clean-up, health check); `ENVIRONMENT.md` also documents `HEALTH_TOKEN`;
`package.json` shortcuts `db:backfill-board-access`, `db:reencrypt-secrets`, `db:purge-tokens` (all dry runs unless
`--apply`); `.gitignore` (`/.next-*/`).

## 5. Skills actually used

| Agent | Invoked / read and applied | Notes |
| --- | --- | --- |
| frontend-ux | `frontend-design` (design plan, copy, type scale, error/empty-state copy in the final batch), `dataviz` (ran the palette validator on chart and calendar colours) | `webapp-testing` not used by this agent (QA ran the browser) |
| backend-arch | `engineering:tech-debt`, `engineering:system-design`, `engineering:architecture`, `security-review` (invoked; found the GitHub private-repo leak, fixed), `writing-plans` (read) | In one middle batch no skill was invoked; the lead required it for later batches. In the final batch `security-review` was invoked once (ticket links), run inline rather than with the sub-agents the skill prescribes; the same checklist was applied by hand, without invoking the skill, to the comment paging and login-race fixes. No findings. In the last round `security-review` was invoked for the Page Tracker links and the environment list (analysis run inline, no findings) and `engineering:code-review` for the logging change (three findings applied: Prisma argument leak, unvalidated ids in logs, `client_secret` not scrubbed); the email-fallback leak was found during that work |
| qa-security | `webapp-testing` (adapted to Node playwright-core + installed Edge), `engineering:testing-strategy`, `engineering:code-review`, `security-review`, `bmad-review` lenses (diff review) | In the last rounds `webapp-testing` was invoked before each browser run and `security-review` for the round-5 access code (run inline, without the skill's sub-agents, because of low memory; no High or Medium findings). The lead ran the visual re-run and the email leak check directly |
| Missing | BMAD UX Designer; any Prisma / PostgreSQL / WebSocket / performance-testing skill | Not installed; nothing was installed or modified |

## 6-7. Tests performed and results

All live checks ran against a disposable local Postgres and a local dev server, never a real database. "Final" is
the last run on the final tree (2026-12-09).

| Check | Start of revamp | Final |
| --- | --- | --- |
| Type check (source; the repo `tsconfig.json` also includes the dev server's `.next-check` cache, so check with a config that leaves out `.next-*`) | clean | clean |
| Unit tests (`npm test` script) | 86 / 86 | 235 / 235 |
| Realtime service tests | 3 / 3 | 5 / 5 |
| `next build` | succeeds | succeeds (only warnings: NextAuth beta's `jose` uses compression APIs the Edge runtime lacks, pre-existing) |
| `verify-tenancy` (live) | 9 / 9 | 9 / 9 + 4 new cases |
| Scoped client in transactions etc. (`scripts/qa/tenant-scope-tx.ts`) | — | 12 / 12 |
| Authorization probe (`scripts/qa/authz-probe.ts`, live HTTP) | 42 pass / 3 fail (QA-02) | 63 / 63 |
| Login limits incl. 30 parallel wrong guesses (`login-limits.ts`) | — | 9 / 9 (30 parallel guesses reach the password check exactly 10 times) |
| Board drag: mouse, touch, keyboard (`e2e-board-dnd.mjs`) | FAIL (never started, never saved) | 3 / 3 |
| Drag in partly loaded Done columns (`e2e-done-paging-dnd.mjs`) | — | 16 / 16 |
| Panel, focus, deep links, theme, wiki save (`e2e-frontend-steps.mjs`) | — | 31 / 31 |
| Assignee-only tickets, Load older, env errors, GitHub, login race (`e2e-step4-fixes.mjs`) | — | 17 / 17 |
| Final checks round 4 (`e2e-final-checks.mjs`) | — | 42 / 42 |
| Round 5: pricing alignment, hydration, comment count, Page Tracker links, env list payload, mirror-ticket rule, logging (`e2e-round5.mjs`) | — | 64 / 64 (run twice) |
| Token clean-up script (`purge-tokens-check.ts`) | — | 13 / 13 |
| Production email fallback leaks nothing (`email-prod-fallback.mts`) | leaked links | 10 / 10 |
| Board hydration (`hydr.mjs`, repeated loads) | ~1 error in 21 loads | 0 errors in 44 loads |
| Logs during all runs (115 JSON lines) scanned for leaks | — | 0 emails, passwords, tokens, cookies, keys or home paths |
| Visual pass: 11 pages × 1440/390 × light/Dracula | contrast and layout defects | 44 / 44 screens: no sideways overflow, no contrast failures, no console errors |

## 8. Issues discovered (existing, not caused by the revamp)

See [ASSESSMENT.md §3](ASSESSMENT.md#3-consolidated-findings). The most serious pre-existing ones: Kanban
drag-and-drop broken; board access not enforced on the server; staff-account takeover by a company Admin; IFlow's own
deployment data shown to customers; an open redirect after login; account lockout by anyone.

## 9. Remaining work

**Needs the owner's approval** (nothing below has been run or applied):

- Production data steps, in this order, with a backup first: `pnpm db:backfill-board-access` (dry run, read the
  per-company report, then `--apply`; must ship in the same release as board-access enforcement), then
  `pnpm db:reencrypt-secrets` (dry run, `--apply`), then set `ENCRYPTION_LEGACY_FALLBACK=off`.
- Migrations: index `Ticket(columnId, order, id)`; `Expense` amounts `Float` → `Decimal`; FK changes only if
  deleting a company fails; dropping the legacy `realtime_doc_store` table.
- Deleting the Supabase/debug leftovers `enable_realtime.js`, `debug-wiki.js`, `desktop.ini`.
- Product choices: merge the Admin page into People (both manage users); per-board ticket numbers (`ENG-42`).
- Committing this work: everything is uncommitted on `v1-saas`. Review the diff, then commit in logical slices.

**Known Low items, not fixed in this session:**

- GitHub page: contributor avatars load from `avatars.githubusercontent.com`, which shows viewers' IP addresses
  to GitHub. Fix: proxy or cache avatars.
- Comments: reaching the oldest of 130+ comments takes about 7 clicks ("Show older" then "Load older"). Consider
  bigger steps.
- Components that compute relative times only in the browser (notifications, people, wiki, meetings, Page Tracker)
  are hydration-safe today. If any of them moves to server rendering, switch it to `useClock()`.
- Lint isn't run: the repo has no ESLint configuration that the current ESLint accepts.
- `getWorkItemDetail` doesn't check that the work item belongs to the active project. It's still company-scoped,
  and every active user can read the Page Tracker.
- Frontend items deferred from the plan: marketing polish, merging duplicate components, filters kept in the URL,
  removing unused dependencies.
- Monitoring: structured logs and `/api/health` exist, but there's no Sentry, uptime monitor or log drain yet.
- From the final QA run (all Low, no data exposure):
  - `getEnvironmentVariables` refuses by throwing, so a denied call shows as a 500 and isn't logged as an
    `authz.*.denied` event like other refusals.
  - Auth.js prints its own plain-text `[auth][error] CredentialsSignin` line on every failed sign-in, because
    `src/lib/auth.ts` sets no `logger`. It contains no identifier.
  - `createLabel` trims the name before validating it, so a malformed name is logged as an error instead of
    returning a validation message. `e2e-round5.mjs` uses this path to trigger an error log; change that trigger if
    you fix it.

Also see [ROADMAP.md](ROADMAP.md) for the commercial-readiness gaps (backups, monitoring, legal and pricing,
billing, Google OAuth verification) and the proposed new modules (billing, live updates, sprints/epics, chat).

## 10. Infrastructure costs and limitations

See [INFRASTRUCTURE_COSTS.md](INFRASTRUCTURE_COSTS.md). Summary: ≈ $25/month minimum (Vercel Pro is required for
commercial use; Railway Hobby), ≈ $45-55/month recommended once customer data is stored (Neon Launch for 7-day
restore). Workload figures are estimates, not measurements.
