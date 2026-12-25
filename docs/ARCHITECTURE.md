# Architecture

## v1 in one picture

```
                       ┌──────────────────────────── Vercel ────────────────────────────┐
 Browser ──HTTPS──────▶│ Next.js 15 app (one deployable)                                 │
   │                   │  (marketing)  website, static            /, /pricing, ...       │
   │                   │  (auth)       sign-in, sign-up, invites  /login, /invite/...    │
   │                   │  (app)        the product                /overview, /board/... │
   │                   │  platform     IFlow staff console        /platform             │
   │                   │  api/*        health, realtime tickets, Google OAuth, tickets   │
   │                   └───────┬───────────────┬──────────────┬───────────────┬──────────┘
   │                           │ Prisma (pooled)│ REST         │ REST          │ REST
   │                           ▼               ▼              ▼               ▼
   │                     PostgreSQL       Upstash Redis     Resend        Google APIs
   │                     (Neon)           (rate limits)     (email)       (Calendar, Meet)
   │                           ▲
   │   WSS (ticket)            │ pg (same database)
   └──────────────────▶ services/realtime (Hocuspocus/Yjs, always-on container)
                             └─ optional Redis pub/sub when running >1 instance
 Browser ──direct upload──▶ Cloudinary (signed by the app, per-company folder)
```

**Why this shape.** For 2-3 companies of 50-100 people, one well-structured web app is faster to build, cheaper to
run and easier to debug than microservices. Only the parts that *can't* run as short-lived serverless functions are
split out: live collaboration needs long-lived WebSocket connections, so it is its own small service. Everything
else stays in the monolith, organised in modules that can be extracted later if load demands it.

## Code layout

```
src/
  app/
    (marketing)/      public website (static)
    (auth)/           login, signup, invite/[token], forgot/reset password, verify-email, change-password
    (app)/            the product (layout checks the session; every query is company-scoped)
    platform/         IFlow staff console (cross-company, staff only)
    api/              route handlers: health, realtime/token, google/*, tickets/*
  server/
    actions/          server actions for the product. Use `prisma` (company-scoped) ONLY.
    auth/             sign-up, invites, password reset, email confirmation. Run before a company is known,
                      so they use `basePrisma` and always set organizationId explicitly.
    platform/         staff console queries and actions (cross-company, guarded)
    public/           website forms (contact)
  lib/
    db/               base client, tenant scoping, org context, schema metadata (+ tests)
    prisma.ts         the company-scoped client every feature uses
    auth.ts           NextAuth (credentials), session validation, rate limits
    auth.config.ts    edge middleware rules (public paths, sign-in redirects)
    email/            Resend sender and templates
    ...               feature libraries (page-tracker, meetings, columns, seats, audit, tokens, ...)
  components/         UI kit (components/ui), shared app chrome, feature components, marketing
services/
  realtime/           WebSocket service for live wiki editing (own package, own deploy)
prisma/
  schema.prisma       data model
  migrations/         SQL migrations (apply with `prisma migrate deploy`)
  seed.ts             local demo data (two companies)
scripts/
  db/tenant-guards.ts      generates the cross-company trigger migration
  db/verify-tenancy.ts     end-to-end isolation check against a database
  make-platform-admin.ts   grant/revoke IFlow staff access
```

## Request lifecycle (product pages)

1. **Middleware** (`src/middleware.ts` + `auth.config.ts`, edge): decodes the session cookie. Visitors to app pages
   are sent to `/login`; addresses that don't exist show the website's 404; `/api/*` gets a 401; `/platform` needs the
   staff flag. It does no database work. A new page folder must be added to `APP_SECTIONS` (a test checks this).
2. **Layout / page** (`src/app/(app)/layout.tsx`): `auth()` re-validates the session against the database (cached
   30 s per user): deactivated users, suspended companies and sessions older than the last password change are
   signed out.
3. **Data access**: `prisma` from `@/lib/prisma` resolves the company from the request (session cookie, or an explicit
   `withOrg()` / `prismaFor()` scope) and rewrites every query to that company. See [MULTI_TENANCY.md](MULTI_TENANCY.md).
4. **Caching**: reference data (users, labels, projects, boards) is cached per company with `unstable_cache`, tagged
   `org:<id>:ref:<kind>` and revalidated by the actions that change it.

## Performance notes

What actually made the old app feel slow, and what v1 does about it:

| Cause | v1 change |
| --- | --- |
| App servers and database in different regions (every query crosses continents) | Deploy guide pins the Vercel function region next to the database ([DEPLOYMENT.md](DEPLOYMENT.md)) |
| Several queries per page run one after another | Layout queries run in parallel; reference data is cached per company |
| Presence written to the database every 30 s per open board | At most one write a minute per person, only while the tab is visible |
| Notifications polled every 30 s even in background tabs | Paused while the tab is hidden, refreshed when it returns |
| Wiki sync through a third-party broadcast channel without auth | Own realtime service with signed tickets and server-side persistence |

Supabase Postgres itself was not the bottleneck; region placement and request patterns were. v1 runs on any
PostgreSQL; Neon is recommended because it is easy to place in the same region as Vercel.

## Scaling path

| Stage | Load | What changes |
| --- | --- | --- |
| **v1 (now)** | 2-3 companies, ≤300 people | One Next.js app on Vercel, one Postgres (Neon, pooled), one realtime instance, Upstash for rate limits |
| **~25 companies / 2,500 people** | | Realtime: 2+ instances with `REDIS_URL`; move board/notification polling onto the realtime service; background worker for email and Google sync; Sentry + uptime alerts |
| **~100-500 companies** | | Postgres row-level security as a 4th isolation layer (the column defaults already read `app.org_id`); read replica for reports; search service; per-company rate limits; SSO; dedicated database option for large customers (the scoped client already takes the company per request, so routing a company to its own database is a client-factory change) |

The isolation model, the company-scoped client and the realtime ticket design do not change across these stages.
See [ROADMAP.md](ROADMAP.md).
