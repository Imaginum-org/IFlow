# IFlow

IFlow is a work management product for teams of 10 to 500: Kanban boards, page-by-page delivery tracking with
reviews and test cases, meetings with Google Calendar and Meet attendance, a live team wiki, and people/workload views
in one workspace. Each customer company gets its own workspace, separated in the app and in the database.

**Version 1** is built for the first 2-3 customer companies (50-100 people each) and is structured to grow to hundreds
of companies without a rewrite. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start (local)

```bash
pnpm install
cp .env.example .env            # fill in DATABASE_URL, DIRECT_URL, AUTH_SECRET, ENCRYPTION_KEY at minimum
pnpm prisma migrate deploy      # create the schema
pnpm db:seed                    # two demo companies (Imaginum, Acme Demo)
pnpm dev                        # http://localhost:3000
```

Optional, for live wiki editing: `cd services/realtime && npm install && npm run dev` and set
`NEXT_PUBLIC_REALTIME_URL=ws://localhost:1234` plus the same `REALTIME_SECRET` in both places.

## Checks

```bash
pnpm test                       # unit tests, tenant-scoping rules, trigger/schema sync
npx tsc --noEmit -p .           # types
pnpm db:verify-tenancy          # end-to-end data isolation against your dev database (after db:seed)
cd services/realtime && npm test
```

## Documentation

| Doc | What's in it |
| --- | --- |
| [docs/FEATURES.md](docs/FEATURES.md) | Every feature, who can use it, where it lives in the code |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the system fits together and how it scales |
| [docs/MULTI_TENANCY.md](docs/MULTI_TENANCY.md) | How company data is kept separate, and the rules for writing code |
| [docs/DATABASE.md](docs/DATABASE.md) | Models, migrations and conventions |
| [docs/AUTH_AND_ACCOUNTS.md](docs/AUTH_AND_ACCOUNTS.md) | Sign-up, invites, sign-in, sessions, password reset, email confirmation |
| [docs/REALTIME.md](docs/REALTIME.md) | The realtime service (live wiki editing) |
| [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) | Every environment variable and API key, and where to get it |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Production setup and release steps |
| [docs/MIGRATION_FROM_SUPABASE.md](docs/MIGRATION_FROM_SUPABASE.md) | One-time upgrade of the existing production database to v1 |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Running the service: staff console, customers, backups, secrets |
| [docs/VERSIONS.md](docs/VERSIONS.md) | How versions work and how to release one |
| [desktop/README.md](desktop/README.md) | IFlow for Windows: how it works, building and releasing it |
| [docs/ROADMAP.md](docs/ROADMAP.md) | What comes next (chat, billing, SSO, scale-out) |

## Tech stack

Next.js 15 (App Router) · React 19 · TypeScript · Prisma 5 + PostgreSQL · NextAuth v5 (credentials, JWT) ·
Tailwind CSS · TipTap + Yjs + Hocuspocus (live wiki) · Resend (email) · Upstash Redis (rate limits) · Cloudinary (images)

---
*IFlow by Imaginum*
