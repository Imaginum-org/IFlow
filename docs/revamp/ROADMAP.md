# Commercial revamp roadmap

Builds on [ASSESSMENT.md](ASSESSMENT.md). Order: security and data integrity first, then the shared design system,
then module-by-module improvement, then new modules. Every step is small, reversible, and checked by
`tsc` + unit tests, then verified by qa-security. **No step in phases R1-R3 needs a database migration.**

Legend (status as of 2026-12-09; nothing committed or deployed): ✅ done in this session · 🔄 in progress · ⏳ approved, queued · ❓ needs the owner's decision · 💡 proposed.

## R1: Security and data integrity (before any customer)

| # | Work | IDs | Owner | Status |
| --- | --- | --- | --- | --- |
| 1 | Make Kanban drag-and-drop work again (pointer handler + drop computation), with unit tests | QA-21, FE-01 | FE | ✅ live: mouse, touch, keyboard |
| 2 | Enforce board access on the server: board page, ticket API, every ticket/comment/assignee/label/column action, sidebar, fingerprint; mentions and assignments only notify people with access; creation paths fill access lists; dry-run backfill script | QA-01, BE-01, QA-07, QA-13, QA-14 | BE | ✅ live (authz probe 63/63); production backfill ❓ |
| 3 | Company Admins can't reset, demote or deactivate IFlow staff accounts | QA-02 | BE | ✅ live |
| 4 | Deployments page and indicators for IFlow staff only; no mock data in production | QA-03, BE-10, FE-13 | BE + FE | ✅ live |
| 5 | Environments: delete by `{id, environmentId}`, validation, import cap in one transaction; fast v2 encryption that still reads v1; dry-run re-encrypt script, then remove the hard-coded fallback key | BE-03/04/05 | BE | ✅ live; production re-encrypt ❓, then fallback off |
| 6 | Wiki: delete only by creator / Admin / Manager, validation, generic errors, server decides when to reset live state | BE-06, BE-23 | BE | ✅ live |
| 7 | Auth: count only failed logins + identifier/IP bucket; safe redirect (TAB/newline/backslash); trusted client IP; email links never built from the Host header in production; bump session version on deactivation/role change; generic sign-up email | BE-08/14/18/21, QA-08/09/20/22 | BE | ✅ live (incl. login race: 10 of 30) |
| 8 | Realtime: close connections whose ticket expired, 4 MB message cap, error logging, verify DB TLS | BE-09/28, QA-15 | BE | ✅ unit |
| 9 | One shared id schema for server-action inputs; last project can't be deleted | BE-07/20/33, QA-23 | BE | ✅ |
| 10 | Authorization regression tests (board access, staff targets, env IDOR, wiki permissions, redirects) + disposable-DB scripts | QA plan items 1-2 | QA | ✅ scripts in `scripts/qa/` |

## R2: Shared design system and UX reliability

| # | Work | IDs | Owner | Status |
| --- | --- | --- | --- | --- |
| 11 | Kit Sheet; ticket panel with Escape, focus, scroll lock; failed edits roll back; shareable `?ticket=` links | FE-05/17/18 | FE | ✅ live |
| 12 | Board name in the top bar, correct role labels, create-first-project form, no native `confirm()` | FE-10/16/19/24 | FE | ✅ |
| 13 | Theme: all dark themes get dark variants and native controls; one provider; toasts follow the theme; reduced motion; marketing keeps its own brand theme | FE-02/15/32/33 | FE | ✅ visual pass |
| 14 | Kit accessibility: linked labels and errors, dialog focus trap and overlay stack, visible focus ring, radiogroup segmented control | FE-03/04/06/48 | FE | ✅ live |
| 15 | Wiki save states with retry; flush on leave | FE-12 | FE | ✅ live |
| 16 | Board performance (selectors, memo, no `layout` animation), touch and keyboard drag with announcements | FE-07/08 | FE | ✅ live |
| 17 | Mobile sidebar renders once; kit Menu/Popover replace six hand-rolled dropdowns | FE-09/20 | FE | ✅ |
| 18 | In-app error boundary, styled global error, real 404, no forced splash, skip link | FE-22/23/34, QA-16 | FE | ✅ |
| 19 | Overdue sweep moves from page load to an explicit action, by column category, logged | BE-02, FE-36 | BE + FE | ✅ live |
| 20 | Design tokens: type scale (no half pixels, 11 px floor), tertiary text token, semantic status colours per theme, z-index scale; migrate directory by directory | FE-28/29/30/47 | FE | ✅ + contrast fixes from the visual pass |

## R3: Performance and module upgrades

| # | Work | IDs | Owner | Status |
| --- | --- | --- | --- | --- |
| 21 | Server-side dashboard aggregates by `completedAt` in the company's timezone; readable Reports at 50-100 people (team totals, top 8 + Other, table view); validated chart palette | BE-30, FE-11/14/25/27 | BE + FE | ✅ (negative cycle time fixed) |
| 22 | Done-column paging + limits on ticket API includes; cheaper board fingerprint | BE-13, QA-10 | BE + FE | ✅ live (+ "Load older" in the panel) |
| 23 | GitHub overview through a cached server proxy (optional fine-grained public-only token) | BE-31, FE-35 | BE + FE | ✅ live |
| 24 | ⌘K search across tickets, people, wiki, tracker, filtered by board access | BE-32, FE-21 | BE + FE | ✅ |
| 25 | Transactions for column reorder, ticket order, seat and last-admin checks; errors no longer swallowed by old fallbacks | BE-22/24, QA-12 | BE | ✅ |
| 26 | Structured logs, richer `/api/health`, purge expired tokens, Prisma pool settings in docs | BE-15/16/27 | BE + lead | ✅ (health details behind `HEALTH_TOKEN`) |

## Decisions needed from the owner ❓

| Item | Why it needs you | Recommendation |
| --- | --- | --- |
| Run `scripts/db/backfill-board-access.ts --apply` on production | Changes production data; once board access is enforced, people missing from a board's list lose access | Run the dry run first and read its per-company report |
| Run the secret re-encryption script on production, then disable the fallback key | Touches every stored secret | Dry run, backup, apply, verify, then disable |
| Additive index `Ticket(columnId, order, id)` (Done-column paging sort) | Migration | Yes, before the largest boards pass a few thousand Done tickets |
| `Expense` amounts `Float` → `Decimal` | Non-additive migration | Yes, in a maintenance window, before invoicing anything from it |
| User FK `RESTRICT` → `CASCADE`/`SET NULL` | Only if deleting an Organization fails (BE-12) | Verify first with a scripted delete |
| Drop legacy `realtime_doc_store` | Destructive | After confirming the realtime service no longer reads it |
| Delete `enable_realtime.js`, `debug-wiki.js`, `desktop.ini` (Supabase/debug leftovers) | Deleting tracked files | Yes |
| Admin page vs People page both manage users (FE-26) | Product choice | Merge into People in R3 |
| Per-board ticket numbers (`ENG-42`) | Migration + backfill | Yes, post-R3 |

## After R3: new modules (proposed 💡)

In this order, because each builds on the previous:

1. **Billing and plan limits** (Razorpay, GST invoices, trial enforcement), **data export**, **email notifications**,
   **Sentry**. These are commercial necessities, not features (`docs/ROADMAP.md` 1.1).
2. **Live updates over the realtime service** (boards, notifications, presence), replacing polling. This is also
   the foundation for chat.
3. **Sprints and backlog view**, **epics** (Jira-side gaps): a `Sprint` model per board, backlog view of
   Backlog-category columns, burndown from `completedAt`.
4. **Channels, DMs, threads, reactions, mentions, read state, typing, presence** (Slack side; `docs/ROADMAP.md` 2.0):
   messages in Postgres with `organizationId`, delivered through the realtime service, with "message → ticket".
5. Customer-facing audit log page, default board access by role/department, 2FA for Admins, SSO.

## Commercial readiness: gaps to close before the first paying customer

| Requirement | State after this session | Gap |
| --- | --- | --- |
| Independent company workspaces | ✅ | — |
| Secure tenant isolation | ✅ verified live + 13 extra probes | Add QA's transaction probe to `verify-tenancy` (BE-11) |
| Authorization inside a company | ✅ verified live (authz probe 63/63) | Production backfill must ship with the release |
| Reliable authentication | ✅ verified live | 2FA for Admins (post-R3) |
| Role management, invitations | ✅ (seat check under row lock) | — |
| Error handling | ✅ error boundaries, readable action errors | Sentry |
| Data persistence | ✅ (wiki save states verified) | — |
| **Backup and recovery** | ❌ manual | Neon Launch (7-day restore) + nightly `pg_dump` + one practised restore |
| **Logging and monitoring** | 🔄 structured security logs + `/api/health` done | Sentry, uptime monitor on `/api/health`, log drain |
| Rate limiting | ✅ (trusted IP, race closed) | Upstash required in production |
| Basic audit trail | ✅ for workspace/people/staff events | Secret reads not audited (QA-18) |
| Responsive, accessible UI | ✅ visual pass 44 screens, keyboard/touch drag | Full WCAG audit not done |
| Reliable messaging | n/a | Chat not built |
| Reliable collaborative editing | ✅ | — |
| Operational cost visibility | ✅ [INFRASTRUCTURE_COSTS.md](INFRASTRUCTURE_COSTS.md) | Measure first two weeks |
| Deployment documentation | ✅ `docs/DEPLOYMENT.md`, `ENVIRONMENT.md`, `OPERATIONS.md` updated | — |
| **Legal and pricing** | ❌ placeholders | Prices in `src/lib/marketing/content.ts`; lawyer review of Terms/Privacy |
| **Billing** | ❌ manual | Manual invoicing is workable for 2-3 customers |
| Google OAuth verification | ❌ | Start now; takes weeks |

A green build is not production readiness. The gaps marked ❌ must be closed, and R1 must be complete and verified,
before onboarding a paying customer.
