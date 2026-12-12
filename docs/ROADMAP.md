# Roadmap

## Known limits of v1

These are deliberate choices for the first 2-3 customers. Each has a planned fix below.

| Limit | Effect today | Planned fix |
| --- | --- | --- |
| No billing | Payment, trial ends and suspension are handled by hand in `/platform` | 1.1 Billing |
| Plan features not enforced, except seats | Every plan gets every feature | 1.1 Billing |
| Website prices are placeholders; terms and privacy are drafts | Must be finalised before selling | Business task: set prices, have both pages reviewed by a lawyer |
| Boards and notifications refresh by polling (light checks every 10 s and 30 s, paused in hidden tabs) | Up to 10 s delay; some background load | 1.1 Live updates |
| New members get access to every existing board | Admins restrict access afterwards in People | 1.2 Default board access per role/department |
| No data export | Export requests are done by hand with SQL | 1.1 Export |
| One company per account | Someone working for two customers needs two accounts (two emails) | 2.x Memberships and a workspace switcher |
| Without the realtime service, two people editing one notebook means the last save wins | Only when `NEXT_PUBLIC_REALTIME_URL` is empty | Deploy the service |
| No error tracking | Problems are found through logs and user reports | 1.1 Sentry |
| Deleting a workspace is SQL-only | Staff run one SQL statement | 1.2 Delete in `/platform`, after a waiting period |
| No issue keys (DEV-42), issue types, epics or sub-tasks; Kanban only, no backlog, list or sprints | Teams coming from Jira miss them | Next: work tracking like Jira |
| Columns can't be added, reordered or deleted from the app; boards and projects can't be renamed | Staff or SQL needed for changes | Next: work tracking like Jira (W1) |
| Kanban tickets have no image attachments (Page Tracker has them) | Screenshots go in comments as links | Next: work tracking like Jira (W2) |

## Next: work tracking like Jira (about 5-6 weeks, before 1.1)

Decided 2026-12-12. A board works like a Jira space: it has a key, and its issues are numbered per board (DEV-42).
Board access stays the permission boundary; a project stays the folder for boards, Page Tracker, wiki and meetings.
Each board is Kanban or Scrum. Setup stays simple: good defaults, no schemes or screens.

- **W1:** board keys and issue numbers (old links keep working), issue types (Epic, Story, Task, Bug, Sub-task),
  a global Create dialog (`C` shortcut), board and column settings (add, reorder, rename, delete columns; rename
  boards and projects).
- **W2:** epics and sub-tasks, links (blocks, relates to, duplicates), watchers, notifications for watchers, images
  on issues.
- **W3:** list and backlog views, filters kept in the URL, saved filters, bulk edit, CSV export.
- **W4:** Scrum boards: sprints, story points, burndown and velocity.
- **W5:** move an issue to another board; its old key keeps working.

## 1.1: before customer 4 (about 4-6 weeks)

- **Billing.** Razorpay subscriptions in INR, with GST invoices. The trial end is enforced: read-only after it
  passes, with reminders before. Plan limits come from one table, `planLimits(plan)`.
- **Live updates** over the realtime service: board changes, notifications and presence are pushed, replacing the
  10-second and 30-second checks. The ticket and company checks stay the same.
- **Email notifications.** Assignment, mention and review emails, plus a daily digest. Each person can turn them
  off.
- **Data export.** A workspace Admin downloads everything as JSON or CSV.
- **Error tracking and alerting.** Sentry for the app and the realtime service; uptime alerts.
- **A background worker** for email, Google sync and digests, so these leave request handlers. A small Node service
  with a Postgres-backed queue (for example pg-boss), so there's no new infrastructure.

## 1.2: operations and trust

- An audit-log page for customer Admins.
- Default board access by role or department for new members.
- Deleting a workspace from `/platform`, with a 30-day grace period.
- Two-factor sign-in (TOTP) for Admins.

## 2.0: Slack-style collaboration (the "Jira + Slack" product)

- **Channels and direct messages** inside a workspace, built on the realtime service. Messages are stored in Postgres
  with `organizationId`, like everything else. Threads, mentions, reactions and file sharing.
- **Work linked to chat:**
  - turn a message into a ticket;
  - ticket and page updates post into the project's channel;
  - ticket links unfurl inline.
- **Search** across tickets, wiki, Page Tracker and messages. Postgres full-text search first, then a search service
  if needed.
- **Integrations:**
  - GitHub (link PRs to tickets; move tickets on merge);
  - incoming webhooks;
  - Google Workspace and Microsoft 365 single sign-on.
- **Memberships:** one person in several workspaces, with a switcher.

## 3.0: hundreds of companies

- **Row-level security in Postgres** as a fourth isolation layer. The `app.org_id` defaults are already in place;
  the work is setting it per transaction in a way that is safe with connection pooling.
- **Data:**
  - a read replica for reports and search;
  - partitioning of the largest tables (activity logs, messages) by company;
  - per-company rate limits and usage metering.
- **Enterprise:**
  - SAML SSO and SCIM provisioning;
  - data-residency options;
  - a dedicated database for large customers. The scoped client already chooses the company per request, so
    routing a company to its own database is a change to how the client is created.
- **Scaling the realtime service:** several instances with Redis, and sharding documents by company if needed.

See [ARCHITECTURE.md](ARCHITECTURE.md#scaling-path) for how each stage changes the system.
