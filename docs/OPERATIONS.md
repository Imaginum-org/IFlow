# Operations: running IFlow for customers

## The staff console (`/platform`)

Only IFlow staff can open it (see [AUTH_AND_ACCOUNTS.md](AUTH_AND_ACCOUNTS.md#iflow-staff-platform-admins)). Every
change is written to the workspace's audit log, along with the staff member who made it.

| Task | Where |
| --- | --- |
| See all workspaces: plan, status, seats used, tickets, last activity | `/platform` |
| Create a workspace for a customer and invite its first Admin | `/platform` → **New workspace** |
| Change name, plan, status, seat limit, trial end | `/platform/orgs/<id>` |
| Invite a new Admin (for example, when the old one left) | `/platform/orgs/<id>` → admin invite |
| Read the workspace's audit log, members and pending invites | `/platform/orgs/<id>` |
| Delete a workspace, with 30 days to change your mind | `/platform/orgs/<id>` → **Delete workspace** |
| See contact-form leads from the website | `/platform/leads` |

## Onboarding a customer

1. Agree the plan and the number of seats.
2. Create the workspace in `/platform`:
   - Set the plan and a **seat limit** equal to the seats they bought. Leave the limit empty for unlimited.
   - Set the trial length if they start on a trial.
   - Enter their Admin's email. The invitation is valid for 14 days and is emailed if Resend is set up.
     The link is also shown on screen to send yourself.
3. Their Admin joins, then invites the team from **People**. Invitations and joins stop at the seat limit.

With `SIGNUP_MODE=open`, customers can also start on their own at `/signup` (14-day Team trial). They then appear in
`/platform`, and you take over from there.

## Trials, billing and suspension (manual in v1)

v1 has **no payment integration**. The trial end date is shown in `/platform` but **not enforced**.

- **Weekly:** review workspaces in TRIAL. Contact each customer before their trial ends.
- **Paid:** set the status to **ACTIVE**, and the plan and seat limit to match the invoice.
- **Not paying, after notice:** set the status to **SUSPENDED**. Members are signed out within about 30 seconds and
  can't sign in. Data is kept, and setting ACTIVE restores access. Staff can still sign in.
- **Leaving:** set **CLOSED**, which blocks sign-in the same way. Delete the data on request (below).

Plan limits other than seats (for example, features per plan) are not enforced in v1. Prices on the website are in
`src/lib/marketing/content.ts`. **They are placeholders: set them before launch.**

## Customer requests

| Request | How |
| --- | --- |
| Someone forgot their password | Their Admin resets it from **People**, or they use "Forgot password" if their email is confirmed |
| The Admin left the company | `/platform/orgs/<id>` → invite a new Admin |
| Export our data | No export button in v1. Export the workspace's rows with SQL (every table has `organizationId`), or ask the developer. Planned on the roadmap. |
| Delete our data | Confirm in writing with the customer first. `/platform/orgs/<id>` → **Delete workspace**: type its handle to confirm. The workspace closes at once (nobody can sign in), its admins are emailed, and it is deleted for good 30 days later by the daily clean-up (`CRON_SECRET`), or with **Delete now** once the date has passed. Until then, **Cancel deletion and reopen** puts it back as it was. The deletion removes every company table's rows in one transaction and leaves a `DeletedWorkspace` record (name, handle, counts, who and when). **Once deleted it can't be undone**, except from backups. |
| Remove one person | Their Admin deactivates them in **People**. They're signed out within about 30 seconds. |

## Backups

- Use your database provider's point-in-time restore. Check how far back your plan can restore, and make it at
  least 7 days before you take on customers (this usually means a paid plan).
- Also keep a **daily** `pg_dump` in storage you control and that is encrypted:

  ```bash
  pg_dump "$DIRECT_URL" --format=custom --no-owner --no-privileges --file="iflow-$(date +%F).dump"
  ```

  Schedule it (a cron job on a small server, or a scheduled CI job that uploads to encrypted storage). Keep 30
  days.
- **Practise a restore** into a scratch database once a month, and before every risky migration.

The Terms of Service promise daily backups and deletion within 30 days of a request. Keep these jobs running.

## Monitoring

- Uptime monitors on `/api/health` (app and database) and the realtime service's `/health`.
- Look at Vercel's logs and Railway's logs when something is reported.
- Watch the database's storage and connection count in the Neon console.

## One-time steps after the 2026-12 revamp

Both scripts are **dry runs by default**: they print what they would change and change nothing. Run each one with the
production `DIRECT_URL`, read the output, take a backup (or a Neon branch), then add `--apply`.

| Script | What it does | When |
| --- | --- | --- |
| `pnpm tsx scripts/db/backfill-board-access.ts` | Board access used to be a display filter only; it is now enforced. This grants access rows so nobody loses a board they actually use (empty or deactivated-only lists, people with no boards, people who created, were assigned, commented on or worked on tickets there). It only **adds** rows. The "still denied" list shows deliberate restrictions that stay in place. `--mode=all` grants every missing pair instead. | In the same release that ships board-access enforcement |
| `pnpm tsx scripts/db/reencrypt-secrets.ts` | Rewrites environment-variable values and the Google refresh token in the new encryption format. | After the release; then set `ENCRYPTION_LEGACY_FALLBACK=off` and redeploy |

## Routine clean-up

`pnpm db:purge-tokens` deletes sign-in links, email confirmations, password-reset tokens and invitations that
expired more than 30 days ago (`--days=N` to change, `--org=<slug>` for one company). Dry run by default; add
`--apply` to delete. It prints the target database first. Safe to schedule weekly.

## Health check

`/api/health` returns `ok`, `db`, response time, `version` (the deployed commit) and `release` (IFlow's version) to anyone (point uptime monitors at it). With the header
`x-health-token: $HEALTH_TOKEN` it also shows whether rate limits use Upstash and whether email and realtime are
configured. Expect `rateLimit: "upstash"` in production.

## Secrets

| Secret | Rotation |
| --- | --- |
| `AUTH_SECRET` | Change any time; everyone is signed out |
| `REALTIME_SECRET` | Change it in the app and the realtime service together; open editors reconnect |
| `RESEND_API_KEY`, Upstash token, Cloudinary secret, Google client secret | Create a new one at the provider, update the environment, redeploy, then delete the old one |
| `ENCRYPTION_KEY` | **Don't rotate in v1.** There's no re-encryption tool yet, and changing it makes saved environment variables and the Google connection unreadable. Keep a copy in your password manager. |
| Database passwords | Rotate at the provider, update `DATABASE_URL`/`DIRECT_URL` in the app and the realtime service |

## Staff access

- **Grant:** `pnpm tsx scripts/make-platform-admin.ts <username|email>` with the production `DATABASE_URL`.
- **Revoke:** add `--revoke`.
- Keep staff to as few people as possible. Staff can see every workspace's members and settings in the console.
