# Infrastructure cost assessment (first 2-3 customers)

Date: 2026-12-09. Plan limits were checked against the providers' own pages on that date (sources at the end). Free
tiers change often: re-check each limit before signing a customer. **Workload figures are estimates from the code's
request patterns, not measurements.** Measure the first two weeks of real use before upgrading anything.

## Summary

| | Monthly cost |
| --- | --- |
| Absolute minimum that is allowed for a commercial product | **≈ $25** (Vercel Pro $20 + Railway Hobby $5) |
| Recommended once real customer data is stored | **≈ $45-55** (+ Neon Launch for 7-day point-in-time restore) |
| Likely at 300 users if nothing is optimised | ≈ $55-75 (Vercel usage over the included credit; Neon compute) |

The one cost you **can't** avoid: Vercel's Hobby plan is for personal, non-commercial use only, so a paid product
must be on Pro. The one cost you **shouldn't** avoid: Neon's free plan restores only 6 hours back, which doesn't
meet the "daily backups" promise in the Terms.

## Per service

| Service | Purpose | Plan now (assumed) | Free tier | Relevant limits | Expected use at 100 / 200 / 300 users | What happens at the limit | Alternatives | Upgrade trigger |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Vercel** | Next.js app, website, staff console | Hobby? | Yes, **non-commercial only** | Pro: $20/mo incl. $20 usage credit, 1 deploying seat (+$20 per extra seat) | ≈ 4 / 7 / 11 M function calls/month from polling alone (see below) | Hobby: projects can be shut down without notice. Pro: on-demand billing past the credit | Netlify Free (commercial use allowed, 300 credits/mo; Next.js support less mature); self-host on a small VPS with the realtime service | **Now** (before the first paying customer) |
| **Neon** | PostgreSQL | Free | Yes | 1 GB storage/project, 100 CU-hours/mo, scale-to-zero after 5 min (fixed on Free), **6 h restore window**, 5 GB egress | Storage ≈ 0.4 / 0.8 / 1.3 GB per year of use; compute awake ~11 h per working day because of polling | Writes that grow storage fail at 1 GB; compute suspends when hours run out | Self-hosted Postgres on a VPS (more ops work); keep Neon | **Before storing a paying customer's data** (7-day restore), or storage > 0.7 GB, or CU-hours > 80/mo |
| **Railway** | Realtime service (Hocuspocus/Yjs WebSockets) | Hobby? | Free plan sleeps when idle; trial credit is one-time | Hobby $5/mo incl. $5 usage, always on | < 30 concurrent WebSocket connections (only people with a wiki page open); ~100-150 MB RAM | Free: service sleeps and live editing breaks | Fly.io, Render (free tier sleeps), small VPS | Hobby **now**; Pro only for multiple instances |
| **Upstash Redis** | Shared rate limits | Free | Yes, permanent | 500K commands/mo, 256 MB, 10 GB bandwidth, 1 free database | ≈ 10K / 20K / 40K commands/mo (auth endpoints + upload signatures) | Requests fail; app falls back to per-instance memory limits (weaker) | In-memory only (not recommended on serverless) | > 400K commands/mo (would need ~10× current design) |
| **Resend** | Invites, password reset, email confirmation | Free | Yes | **100 emails/day**, 3,000/mo, 3 domains | Onboarding: one invite per person (100 people = 1 full day's quota); afterwards ≈ 100-300/mo | Sending pauses for the day | Brevo free (300/day), Amazon SES (~$0.10 per 1,000) | When email notifications are built (roadmap 1.1), or when onboarding > 100 people per day (invite in batches, or Resend Pro for that month) |
| **Cloudinary** | Image attachments (Page Tracker, Meetings) | Free | Yes | 25 credits/mo (1 credit = 1 GB storage or 1 GB bandwidth or 1,000 transformations), 10 MB per image | A few GB at most | Uploads/delivery blocked | Cloudflare R2 (10 GB free, no egress fees; needs code changes) | Credits > 20/mo |
| **Google Cloud** (Calendar, Meet) | Meetings | Free | Yes | OAuth app must be **verified by Google** for external customers | n/a | Unverified: warnings, user cap, 7-day tokens in Testing mode | — | Start verification now (takes weeks) |
| **Error tracking** (not yet in place) | Find failures | — | Sentry Developer (free, 1 user, 5K errors/mo) | | | Events dropped past quota | Self-hosted GlitchTip | Add before first customer |
| **Uptime monitoring** (not yet in place) | Alert when app or realtime is down | — | Better Stack free tier | | 2 monitors (`/api/health`, realtime `/health`) | | | Add before first customer (check the free plan permits commercial monitoring) |
| **Backups** (manual today) | Daily `pg_dump` kept 30 days | — | GitHub Actions minutes + Cloudflare R2 free 10 GB | | < 1 GB of compressed dumps | | | Before first customer |

## Capacity planning (estimates)

Assumptions: working day of 9 h, 22 working days a month; 50% of people online at peak; 60% of those with a board tab
visible. Current polling: board fingerprint every 10 s, presence ping every 60 s while visible, notifications every
30 s (paused in hidden tabs). Deployment-status polling (2 × every 30 s) is being removed for customers in this revamp.

| | 100 users | 200 users | 300 users |
| --- | --- | --- | --- |
| Online at peak | 50 | 100 | 150 |
| Polling calls per minute | ≈ 310 | ≈ 620 | ≈ 930 (≈ 15/s; QA's worst case with everyone online on a board ≈ 55/s) |
| Function calls per month (polling) | ≈ 3.7 M | ≈ 7.4 M | ≈ 11 M |
| Database connections | Pooled through Neon's PgBouncer; set `connection_limit=5&pool_timeout=10` on the pooled URL (BE-15) | same | same |
| WebSocket connections | < 10 | < 20 | < 30 (wiki only; no chat yet) |
| New database rows per working day | ≈ 4K | ≈ 8K | ≈ 12K (activity, notifications, tickets, comments, tracker) |
| Database growth per year | ≈ 0.4 GB | ≈ 0.8 GB | ≈ 1.3 GB (crosses Neon Free's 1 GB in ~9-12 months) |
| Message storage | none (chat not built) | none | none; if chat is added: ≈ 0.2-0.4 GB/year at 300 users |
| File storage | a few GB on Cloudinary | | |
| Email | ≈ 100-300/mo after onboarding | | |
| Redis | ≈ 10K commands/mo | ≈ 20K | ≈ 40K |

**What would change these numbers most:** moving board and notification updates from polling onto the realtime
service (roadmap 1.1). That cuts function calls by roughly 90% and lets the database sleep outside working hours.
Until then, the Done-column cap (BE-13) and the board-fingerprint index keep each poll cheap.

**Unverified:** whether the realtime service's idle Postgres pool keeps Neon's compute awake around the clock. If
it does, compute is ≈ 180 CU-hours/month at the minimum size, more than the free 100. Check the Neon console in the
first week.

## Recommended setup for customer 1

1. Vercel Pro (one seat), function region next to the database.
2. Neon: Free while testing with your own team; **Launch before the first customer's real data** (7-day restore).
   Keep one region for everything.
3. Railway Hobby for the realtime service.
4. Upstash, Resend, Cloudinary on free plans; Resend domain verified.
5. Free Sentry + free uptime monitor + nightly `pg_dump` to encrypted storage you control.
6. Start Google OAuth verification.

## Sources

- Vercel: [Hobby plan](https://vercel.com/docs/plans/hobby), [fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines), [Pro plan](https://vercel.com/docs/plans/pro-plan)
- Neon: [free plan limits](https://neon.com/faqs/free-plan-limits-and-quotas), [scale to zero](https://neon.com/docs/guides/scale-to-zero-guide), [pricing](https://neon.com/pricing)
- Railway: [plans](https://docs.railway.com/pricing/plans), [free trial](https://docs.railway.com/pricing/free-trial)
- Upstash: [Redis pricing](https://upstash.com/docs/redis/overall/pricing)
- Resend: [pricing](https://resend.com/docs/knowledge-base/what-is-resend-pricing)
- Cloudinary: [billing and plans](https://cloudinary.com/documentation/billing_and_plans)
- Netlify: [free plan](https://www.netlify.com/blog/introducing-netlify-free-plan)
