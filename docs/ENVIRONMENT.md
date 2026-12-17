# Environment variables and API keys

The app reads `.env` locally and your host's environment settings in production. `.env.example` lists every
variable. Never commit a real `.env`.

`NEXT_PUBLIC_*` values are built into the browser code. After changing one, **redeploy**.

## What you need to provide

| Service | Needed for | Free tier enough for v1? | What to copy |
| --- | --- | --- | --- |
| PostgreSQL (Neon recommended) | Everything | Yes, to start | Pooled and direct connection strings |
| Resend | Invitations, password reset, email confirmation, contact form | Yes | API key; verify your sending domain |
| Upstash Redis | Shared rate limits across server instances | Yes | REST URL and REST token |
| Host for the realtime service (Railway / Fly.io / Render) | Live wiki editing | Usually a few dollars a month | The service's public domain |
| Google Cloud OAuth client | Meetings (Calendar and Meet) | Yes | Client ID and secret |
| Cloudinary | Screenshots in issues and comments, and file attachments on issues | Yes | Cloud name, API key, API secret |
| Vercel / Railway API tokens | Optional deployments page | Yes | Token and project id |

You generate these yourself; they aren't from a provider: `AUTH_SECRET`, `ENCRYPTION_KEY`, `REALTIME_SECRET`.

## Web app

### Required

| Variable | What it does | How to get it |
| --- | --- | --- |
| `DATABASE_URL` | App's database connection (pooled). Add `?pgbouncer=true` behind a pooler in transaction mode. On Vercel also add `&connection_limit=5&pool_timeout=10` so many short-lived function instances can't exhaust the pool. | Neon → Connection details → *Pooled connection* |
| `DIRECT_URL` | Direct connection for migrations | Neon → Connection details → pooling off |
| `AUTH_SECRET` | Signs session cookies. Changing it signs everyone out. | `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `APP_URL` | Public URL, no trailing slash. Used in email links, the sitemap and page metadata. | e.g. `https://iflow.example.com` |
| `NEXTAUTH_URL` | Same value as `APP_URL`. Also the base of the Google redirect URI. | |
| `ENCRYPTION_KEY` | Encrypts environment-variable values and the Google refresh token. **Keep it forever**: with a different key, stored values can't be decrypted. When upgrading, reuse the current production value. | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `ENCRYPTION_LEGACY_FALLBACK` | Optional. Values written before the 2026-12 revamp may have been encrypted with a built-in fallback key; the app can still read them, and logs a warning in production when it has to. After running `scripts/db/reencrypt-secrets.ts --apply` (see [OPERATIONS.md](OPERATIONS.md#secrets)), set this to `off` so the fallback key is never used again. | `off` |

### Email (Resend)

| Variable | What it does |
| --- | --- |
| `RESEND_API_KEY` | Without it, emails are printed to the server log instead of sent (fine for development) |
| `EMAIL_FROM` | Sender, e.g. `IFlow <no-reply@yourdomain.com>`. The domain must be verified in Resend (add the DNS records it shows). Without a verified domain, Resend only delivers to your own address. |
| `SALES_EMAIL` | Receives website contact-form leads. Leads are also listed at `/platform/leads`. |
| `NEXT_PUBLIC_CONTACT_EMAIL` | The address shown on the contact, security and terms pages |

### Recommended

| Variable | What it does |
| --- | --- |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Upstash console → your database → *REST API*. **Treat as required in production**: without them, limits are kept per server instance in memory, so on Vercel each instance has its own counters and brute-force limits multiply. The app logs a warning once in production when they're missing. |
| `NEXT_PUBLIC_REALTIME_URL` | `wss://` address of the realtime service. Empty means the wiki runs without live collaboration. |
| `REALTIME_SECRET` | Shared with the realtime service; 32+ characters. Generate it like `AUTH_SECRET`. |
| `REALTIME_HTTP_URL` | Optional. The realtime service's HTTP address for chat notifications. Empty means `NEXT_PUBLIC_REALTIME_URL` with `ws` changed to `http`. |
| `APP_HOSTS` | Extra hostnames allowed to submit forms, comma-separated, e.g. `www.example.com`. `localhost:3000`, `iflow-imag.vercel.app` and `iflow.unideals.in` are already allowed (`next.config.ts`). |
| `HEALTH_TOKEN` | Optional, **16+ characters** (shorter values are ignored), e.g. a random 32-byte hex string. `/api/health` is public and reports only `ok`, `db`, response time and version. Send the header `x-health-token: <this value>` to also see whether rate limits use Upstash, and whether email and realtime are configured (no secrets either way). Generate it like `AUTH_SECRET`. |
| `SIGNUP_MODE` | `open` (default) lets anyone create a workspace at `/signup`. `closed` shows "talk to us" instead, and you create workspaces in `/platform`. |

### Feature keys

| Variable | Feature | How to get it |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Meetings | Google Cloud console → APIs & Services. Enable the **Google Calendar API** and **Google Meet REST API**. Create an OAuth client of type *Web application* with redirect URI `<APP_URL>/api/google/callback`. Configure the OAuth consent screen. |
| `GOOGLE_REDIRECT_URI` | Meetings (optional) | Only if the redirect can't be derived from `NEXTAUTH_URL` |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Screenshots and file attachments | Cloudinary dashboard → Settings → API Keys. For PDF and ZIP attachments to open, also turn on **Allow delivery of PDF and ZIP files** under Settings → Security (off by default on new accounts). Without the keys, uploads say they aren't set up. |
| `GITHUB_TOKEN` | GitHub overview (optional) | GitHub → Settings → Developer settings → *Fine-grained tokens*. **Public repositories, read-only, no other permissions.** Without it, the server calls GitHub unauthenticated (60 requests/hour, shared and cached for 10 minutes). Never use a classic token or one with private-repository access: every company's admins can point a project at any repository name. The app also refuses non-public repositories. |
| `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_APP_WEBHOOK_SECRET`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET` | GitHub pull requests on issues (optional; all six or none) | Register the IFlow GitHub App once: steps in [GITHUB.md](GITHUB.md). The private key is the `.pem` file GitHub generates; paste it with its line breaks, or as one line with `\n` between lines. Without all six, Admin → GitHub says it isn't set up and the webhook answers 404. |
| `CRON_SECRET` | Daily clean-up (optional, 16+ characters) | Generate it like `AUTH_SECRET`. Vercel Cron sends it to `/api/cron/purge-workspaces` (see `vercel.json`), which deletes workspaces whose 30-day deletion wait has passed. Without it the route refuses every call, and staff use **Delete now** in `/platform` instead. |
| `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID` | Deployments page (optional) | Vercel → Account settings → Tokens |
| `RAILWAY_TOKEN`, `RAILWAY_PROJECT_ID`, `RAILWAY_SERVICE_ID`, `RAILWAY_ENVIRONMENT_ID` | Deployments page (optional) | Railway → Account settings → Tokens |

### Development only

| Variable | What it does |
| --- | --- |
| `PRISMA_LOG_QUERIES=1` | Log every SQL query |
| `SEED_ALLOW_PRODUCTION=1` | Lets `pnpm db:seed` run with `NODE_ENV=production`. Don't use this against a real customer database. |

### No longer used (remove them)

`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.

## Realtime service

See [REALTIME.md](REALTIME.md#configuration): `DATABASE_URL`, `REALTIME_SECRET`, `PORT`, `ALLOWED_ORIGINS`,
`REDIS_URL`, `PG_POOL_MAX`, and (optional) `MAX_MESSAGE_BYTES` (largest WebSocket message, default 4 MB),
`RECHECK_SECONDS` (how often connections with an expired ticket are re-validated, default 60) and
`PG_SSL_NO_VERIFY` (set to `1` **only** for a self-signed local or test database; by default the service verifies
the database's TLS certificate, and Neon's certificates are valid).
