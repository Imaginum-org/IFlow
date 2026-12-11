# Deployment

## What runs where (recommended for v1)

| Piece | Host | Notes |
| --- | --- | --- |
| Web app: website, product and staff console | **Vercel** (Pro plan: Hobby is for non-commercial use only) | Set the function region to match the database |
| PostgreSQL | **Neon** | Same region as the app. Pooled URL for the app, direct URL for migrations. |
| Realtime service (`services/realtime`) | **Railway** (or Fly.io / Render) | Docker, always on, WebSockets |
| Rate limits | **Upstash Redis** | Same region |
| Email | **Resend** | Verified sending domain |
| Images | **Cloudinary** | |

v1 doesn't use any Supabase feature, so any PostgreSQL works. Supabase's Postgres works too: use its transaction
pooler (port 6543, with `?pgbouncer=true`) for `DATABASE_URL`, and its direct or session connection for
`DIRECT_URL`. Neon is recommended because it is simple to place in the same region as Vercel, and because moving
there leaves the old database untouched as a fallback (see [MIGRATION_FROM_SUPABASE.md](MIGRATION_FROM_SUPABASE.md)).

## Choose one region

Put the database, the app's functions, Redis and the realtime service in the **same region**, close to your
customers. Every page makes several database queries, so a cross-continent hop on each one is what makes an app
feel slow.

For customers in India, one option is Singapore: Neon *AWS Asia Pacific (Singapore)* with Vercel region `sin1`.
If your database host offers Mumbai, use Vercel's `bom1`.

In Vercel, the setting is **Project → Settings → Functions → Function Region**.

## First-time setup

1. **Database.** Create a Neon project in your region. Copy the *pooled* connection string into `DATABASE_URL`
   (add `&pgbouncer=true`) and the direct one into `DIRECT_URL`.
2. **Schema.** From your machine, with those two URLs in your environment, run:

   ```bash
   pnpm db:deploy
   ```

   On an empty database this also creates an empty "Imaginum" workspace (`org_imaginum`), which the v1 migration
   uses for existing data. Rename it in `/platform` or leave it unused. Upgrading the existing production database
   is different: follow [MIGRATION_FROM_SUPABASE.md](MIGRATION_FROM_SUPABASE.md) instead.
3. **Realtime service** (Railway example):
   1. New project → *Deploy from GitHub repo* → Settings → **Root Directory** `services/realtime`. Railway builds
      the Dockerfile.
   2. Variables: `DATABASE_URL`, `REALTIME_SECRET`, `ALLOWED_ORIGINS=https://<your app domain>`.
      The service verifies the database's TLS certificate. Neon's are valid; if you point it at a database with a
      self-signed certificate (some test setups), it refuses to connect until you also set `PG_SSL_NO_VERIFY=1`.
      Never set that in production.
   3. Networking → *Generate Domain*. Check that `https://<domain>/health` returns `{"ok":true}`.
4. **Upstash.** Create a Redis database in your region and copy the REST URL and token.
5. **Resend.** Add your domain, create the DNS records it shows, and wait until it is verified. Then create an API
   key and set `EMAIL_FROM` to an address on that domain.
6. **Vercel.**
   1. Import the repository. pnpm is detected from the lockfile, and `postinstall` runs `prisma generate`.
   2. Add the environment variables from [ENVIRONMENT.md](ENVIRONMENT.md) to **Production**, including
      `NEXT_PUBLIC_REALTIME_URL=wss://<realtime domain>`.
   3. **Preview** deployments must not use the production database. Give Preview its own database (a Neon branch)
      or leave its database settings empty.
   4. Set the function region.
   5. Add your domain, then set `APP_URL` and `NEXTAUTH_URL` to it. Add any extra hostnames to `APP_HOSTS`.
7. **Google (Meetings).**
   1. Add `<APP_URL>/api/google/callback` as a redirect URI.
   2. On the OAuth consent screen, set the home page to `<APP_URL>`, the privacy policy to `<APP_URL>/privacy` and
      the terms to `<APP_URL>/terms`.
   3. Each customer connects *their own* Google account, so the app must be **External** and **verified by Google**.
      Before verification:
      - In *Testing* mode, only accounts listed as test users can connect, and Google ends each connection after
        7 days.
      - In *Production* mode, people see an "unverified app" warning and Google caps how many accounts can connect.

      Start verification early, because it can take weeks.
8. **Become IFlow staff.** Sign up at `/signup`, or sign in with your existing account, then run this with the
   production `DATABASE_URL`:

   ```bash
   pnpm tsx scripts/make-platform-admin.ts <your username or email>
   ```

9. **Smoke test.** Check each of these:
   - `/api/health` returns `{"ok":true}`.
   - You can sign in.
   - `/platform` lists workspaces.
   - Invite your own second address and join from the email.
   - A wiki page shows **Live**.
   - Forgot password sends an email.

## Each release

1. Run `pnpm test`, `npx tsc --noEmit -p .` and `pnpm build`. Also run `cd services/realtime && npm test` if the
   service changed.
2. **One-time data steps for the 2026-12 revamp** (production, each needs a backup first; see
   [OPERATIONS.md](OPERATIONS.md#one-time-steps-after-the-2026-12-revamp)):
   - `scripts/db/backfill-board-access.ts` must run **in the same release** that ships server-side board access,
     otherwise people on boards with curated access lists lose access.
   - `scripts/db/reencrypt-secrets.ts`, then `ENCRYPTION_LEGACY_FALLBACK=off`.
3. **Migrations.** Read the SQL first. Take a backup or a Neon branch. Then run `pnpm db:deploy` against production
   *before* the new code goes live.
   - Write migrations so that the code already running keeps working: add first, remove in a later release.
   - The v1 migration is the exception and needs a short maintenance window.
4. Merge to the production branch. Vercel deploys the app; Railway redeploys the realtime service if it changed.
5. Check `/api/health` and the realtime `/health`.

## Rollback

- **App:** Vercel → Deployments → pick the previous deployment → *Instant Rollback*.
- **Database:** migrations only go forward. Restore from your backup (or a Neon point-in-time branch), and roll the
  app back at the same time.

## Monitoring

- **Uptime:** point a monitor (UptimeRobot, Better Stack and others have free plans) at `/api/health` and at the
  realtime service's `/health`. The app returns 503 when it can't reach the database.
- **Logs:** Vercel → Logs, and Railway → service logs.
- **Error tracking:** not in v1. Sentry is on the [roadmap](ROADMAP.md).
