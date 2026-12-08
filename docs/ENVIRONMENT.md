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
| Cloudinary | Image attachments | Yes | Cloud name, API key, API secret |
| Vercel / Railway API tokens | Optional deployments page | Yes | Token and project id |

You generate these yourself; they aren't from a provider: `AUTH_SECRET`, `ENCRYPTION_KEY`, `REALTIME_SECRET`.

## Web app

### Required

| Variable | What it does | How to get it |
| --- | --- | --- |
| `DATABASE_URL` | App's database connection (pooled). Add `?pgbouncer=true` behind a pooler in transaction mode. | Neon → Connection details → *Pooled connection* |
| `DIRECT_URL` | Direct connection for migrations | Neon → Connection details → pooling off |
| `AUTH_SECRET` | Signs session cookies. Changing it signs everyone out. | `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `APP_URL` | Public URL, no trailing slash. Used in email links, the sitemap and page metadata. | e.g. `https://iflow.example.com` |
| `NEXTAUTH_URL` | Same value as `APP_URL`. Also the base of the Google redirect URI. | |
| `ENCRYPTION_KEY` | Encrypts environment-variable values and the Google refresh token. **Keep it forever**: with a different key, stored values can't be decrypted. When upgrading, reuse the current production value. | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |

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
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Upstash console → your database → *REST API*. Without them, limits are kept per server instance in memory, which is weaker on serverless hosts. |
| `NEXT_PUBLIC_REALTIME_URL` | `wss://` address of the realtime service. Empty means the wiki runs without live collaboration. |
| `REALTIME_SECRET` | Shared with the realtime service; 32+ characters. Generate it like `AUTH_SECRET`. |
| `APP_HOSTS` | Extra hostnames allowed to submit forms, comma-separated, e.g. `www.example.com`. `localhost:3000`, `iflow-imag.vercel.app` and `iflow.unideals.in` are already allowed (`next.config.ts`). |
| `SIGNUP_MODE` | `open` (default) lets anyone create a workspace at `/signup`. `closed` shows "talk to us" instead, and you create workspaces in `/platform`. |

### Feature keys

| Variable | Feature | How to get it |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Meetings | Google Cloud console → APIs & Services. Enable the **Google Calendar API** and **Google Meet REST API**. Create an OAuth client of type *Web application* with redirect URI `<APP_URL>/api/google/callback`. Configure the OAuth consent screen. |
| `GOOGLE_REDIRECT_URI` | Meetings (optional) | Only if the redirect can't be derived from `NEXTAUTH_URL` |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Image attachments | Cloudinary dashboard → Settings → API Keys |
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
`REDIS_URL`, `PG_POOL_MAX`.
