# IFlow commercial revamp: technical assessment

Date: 2026-12-09 · Branch: `v1-saas` · Prepared by the team lead from three independent audits:
**frontend-ux** (Agent 1, UI/UX), **backend-arch** (Agent 2, backend, data, realtime), **qa-security** (Agent 3, QA and
security). Every finding below was checked against source code; "Live" means it was also reproduced against a running
copy of the app on a disposable local database.

## 1. What IFlow is today

IFlow v1 is a **working multi-company SaaS**, not a prototype. It's further along than "Jira + Slack" suggests on the
Jira side, and it doesn't yet have the Slack side.

| Area | Status | Notes |
| --- | --- | --- |
| Company workspaces, sign-up, invites, roles (Admin/Manager/Member), seat limits, audit log | Complete | `src/server/auth`, `src/lib/seats.ts`, `src/lib/audit.ts` |
| Tenant isolation (3 layers: scoped Prisma client, fail-closed column defaults, cross-company FK triggers) | Complete, verified | 9/9 `verify-tenancy`; 13/13 extra probes (transactions, groupBy, nested include, relation filters) |
| Account security (rate-limited login, reset, verify, change email, sign-out-everywhere) | Complete, with gaps | Lockout abuse, open redirect (see §3) |
| Projects, Kanban boards, columns with meaning, WIP limits, labels, assignees, comments, @mentions, activity | Complete, with **broken drag-and-drop** at the start of the revamp | QA-21 / FE-01 |
| Per-person board access | **UI only**: not enforced on the server at the start of the revamp | QA-01 / BE-01 |
| My Tasks, Overview, Reports, Calendar | Complete, with chart correctness/scale issues | FE-11, FE-14, BE-30 |
| Page Tracker (design → dev → test per page, reviews, test cases, bugs) | Complete, most mature module | |
| Meetings (Google Calendar + Meet attendance) | Complete | Needs Google app verification before selling |
| Wiki (TipTap + Yjs + Hocuspocus, live cursors) | Complete, with ownership and save-safety gaps | BE-06, FE-12, BE-09 |
| Environments (encrypted per-project variables), Expenses, GitHub overview | Complete, with gaps | BE-03/04/05, BE-31 |
| Staff console `/platform`, marketing site | Complete | Prices and legal pages are placeholders |
| Notifications | In-app + toasts, polled | No email notifications |
| Search | Command palette over nav/boards/projects only | BE-32 adds ticket/people/wiki search |
| **Channels, DMs, threads, reactions, typing, presence-in-chat** | **Not implemented** | Planned as 2.0 in `docs/ROADMAP.md` |
| Sprints, backlogs as a view, epics | **Not implemented** | "Backlog" exists only as a column category |
| Billing, plan enforcement, data export, error tracking | Not implemented | Roadmap 1.1 |

**Baseline checks (start of revamp):** `tsc` clean · 86/86 unit tests · realtime 3/3 · `next build` succeeds ·
`verify-tenancy` 9/9 on a fresh database. No linter is configured.

## 2. Architecture verdict

The shape is right for 2-3 companies of 50-100 people and should be kept: one Next.js app (Vercel), one Postgres
(Neon), one small always-on WebSocket service (Railway), Upstash for rate limits. The tenancy design is the strongest
part of the codebase. **No cross-company data access was found in any live or static probe.** The problems are
inside one company (authorization between roles and boards), in reliability details, and in UI quality.

## 3. Consolidated findings

Severity: Critical / High / Medium / Low. Owner: FE = frontend-ux, BE = backend-arch. Status is updated in
[REVAMP_REPORT.md](REVAMP_REPORT.md).

### Critical and High

| ID | Sev | Problem | Evidence | Owner |
| --- | --- | --- | --- | --- |
| QA-21 + FE-01 | **Critical** | Kanban drag-and-drop doesn't work: `TicketCard`'s own `onPointerDown` replaced dnd-kit's, so drags never started; and even when started, the drop target was read before React ran the state updater, so `moveTicket` was never called | Live (headless Edge) + code | FE |
| QA-01 / BE-01 / QA-07 / QA-14 | High | Per-person board access isn't enforced on the server: a removed member can open the board, read tickets via `/api/tickets/[id]`, create/edit/comment; Managers edit columns on any board; @mentions notify people without access | Live | BE |
| QA-02 | High | A company Admin can reset the password of (and take over) an IFlow staff account in their company, gaining `/platform` over every company | Code | BE |
| QA-03 / BE-10 / FE-13 | High | IFlow's own Vercel/Railway deployment status is shown to every customer (mock data naming a real person when tokens are unset), polled every 30 s per user | Live | BE + FE |
| FE-02 | High | 4 of 6 dark themes partly broken (`dark:` variants only match `.dark`) | Code | FE |
| FE-03/04/05/06 | High | Accessibility: form labels not linked, dialogs without focus trap, ticket panel without Escape, focus ring nearly invisible | Code | FE |
| FE-07/08 | High | Board unusable on touch (scroll starts a drag), no keyboard drag, every card re-renders on each filter keystroke | Code | FE |
| FE-09/10 | High | Mobile sidebar modals mount twice / clipped; workspace with zero projects is a dead end | Code | FE |
| FE-11/14 | High | Reports unreadable at 50-100 people; Overview "completed per day" keyed on `updatedAt` (history rewrites itself) | Code | FE + BE |
| FE-12 | High | Wiki autosave errors are swallowed; "Saved" shows regardless; pending save not flushed on leave | Code | FE |

### Medium

| ID | Problem | Owner |
| --- | --- | --- |
| BE-02 / QA-06 | Viewing a board silently moves overdue tickets to Backlog (by column *name*, no activity log, ignores Page Tracker) | BE + FE |
| BE-03 / QA-04 | Environment-variable delete checks access on one environment, deletes by id in any | BE |
| BE-04/05 / QA-11 | Secret decryption costs ~150 ms blocking CPU per value; production falls back to a public hard-coded key | BE |
| BE-06 / QA-05 | Any member can delete or overwrite any wiki notebook; raw errors returned | BE |
| BE-08 / QA-22 / QA-08 | Anyone can lock a known user out (limit counts all attempts per identifier); per-IP limits trust the left-most `X-Forwarded-For` | BE |
| QA-20 / BE-14 | Open redirect after login: `/login?callbackUrl=%2F%09%2Fevil.example` (live) | BE |
| QA-09 | Email links fall back to the `Host` header when `APP_URL` is unset (link poisoning) | BE |
| BE-09 / QA-15 | Realtime connections stay authorised after the ticket expires or the user is deactivated; no message-size cap | BE |
| BE-11 | `verify-tenancy` doesn't cover transactions/groupBy (QA's probe covers them: 13/13 pass) | BE + QA |
| BE-12 | Deleting an Organization may hit `ON DELETE RESTRICT` user FKs (unverified) | BE |
| BE-13 / QA-10 | Boards load every ticket ever (Done grows forever); polling ≈ 55 server calls/s at 300 users online | BE + FE |
| BE-30 / FE-27 | Dashboards are client-only and aggregate up to 2,000 rows in the browser | BE + FE |
| BE-31 / FE-35 | GitHub overview calls api.github.com unauthenticated from each browser (60/h/IP) | BE + FE |
| FE-15…FE-36 | Duplicate ThemeProvider, toasts always light, native `confirm()`, optimistic UI not rolled back, `?ticket=` not shareable, mislabelled roles, hand-rolled dropdowns without keyboard support, no in-shell error boundary, forced 1.4 s splash, calendar palette fails colour-blind check, 35 ad-hoc font sizes, low-contrast tertiary text, hard-coded colours, no reduced-motion | FE |

### Low (selection)

Prisma pool settings (BE-15), structured logging and richer health check (BE-16), upload limits only client-side
(BE-17), sign-up email abuse (BE-18), account enumeration (BE-19), session fail-open window (BE-21), multi-step writes
without transactions and racy seat checks (BE-22, QA-12), dead fallbacks swallowing errors and root-level leftovers
(BE-24), money as `Float` (BE-25), no CSP (BE-26), expired tokens never purged (BE-27), realtime DB TLS not verified
(BE-28), `assignTicket` accepts inactive users (QA-13), members can set a teammate's email in Meetings (QA-17), no
audit trail on secret reads (QA-18), unused dependencies (FE-39), per-board ticket numbers (FE-42).

## 4. Database design notes

- Schema (34 models, 7 migrations) is consistent: every company table has `organizationId` with a fail-closed default,
  compound per-company uniques, and guard triggers.
- Weak spots: unbounded reads (board, calendar, reports, people, expenses); `Float` money; ~19 user FKs with
  `RESTRICT`; legacy `realtime_doc_store` table; no `Ticket(columnId, completedAt)` index for Done-column paging.
- **No migrations were written in this revamp.** Index/type/FK changes are listed in the roadmap as approval items.

## 5. Performance concerns

1. Polling: boards every 10 s, notifications every 30 s, deployment status every 30 s (two components). At 300 users
   online that's roughly 55 server-action calls/s and ~150 queries/s, and it keeps the Neon compute awake all day.
2. `router.refresh()` reloads the entire board (all Done tickets) for every viewer on any change.
3. Blocking PBKDF2 per secret value (150 ms each).
4. Client-side dashboards and an unbounded board payload.

## 6. Skills used in the audit

| Agent | Skills read and applied | Missing |
| --- | --- | --- |
| frontend-ux | `frontend-design` (design plan), `dataviz` (ran its palette validator: Overview series pass, Calendar palette fails) | BMAD UX Designer: not installed (only a commented example in `.agents/skills/bmad/assets/modules.toml`); `webapp-testing` not used (app wasn't runnable for this agent) |
| backend-arch | `engineering:tech-debt` (priority formula), `engineering:system-design`, `engineering:architecture` (choice of a central authz helper over a Prisma extension or RLS), `security-review` (categories + ≥8/10 confidence filter), `writing-plans` (plan structure) | No Prisma, PostgreSQL or WebSocket skill installed |
| qa-security | `webapp-testing` (adapted to Node `playwright-core` driving the installed Edge), `engineering:testing-strategy`, `engineering:code-review`, `security-review`; `engineering:debug` read; `bmad-review` reserved for diff review | No performance-testing skill installed |
| lead | `writing-plans` structure for the roadmap | |
