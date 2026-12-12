# Realtime service (live wiki editing)

`services/realtime` is a small Node service built on [Hocuspocus](https://tiptap.dev/docs/hocuspocus) 2 and Yjs.
It lets several people edit a wiki notebook at the same time, and it saves the shared document to Postgres. It is a
separate service because serverless functions can't hold WebSocket connections open.

It replaces the Supabase broadcast channel the wiki used before. That channel could be joined with the public key
and no sign-in, so anyone who knew a notebook id could read and change it.

## How a connection works

1. **Ticket.** The wiki page asks the app for a ticket: `GET /api/realtime/token?notebookId=…`.
   - The app checks the session and loads the notebook with the company-scoped client, so another company's
     notebook returns 404.
   - It signs a ticket with `REALTIME_SECRET` (HS256, valid 10 minutes) naming the user, the company and the
     document `notebook:<id>`.
2. **Connect.** The browser connects to `NEXT_PUBLIC_REALTIME_URL` and sends the ticket. The service checks:
   - the signature and expiry;
   - that the ticket names this document;
   - that everyone connected to the document is from the same company;
   - that the notebook exists in that company.

   A new ticket is fetched on every reconnect.
3. **Edit.** Changes sync between everyone on the document. Cursors show names and colours.
4. **Save.** The service saves the Yjs state to `Notebook.ydoc`: 2 seconds after the last change, at least every
   10 seconds during continuous typing, and when the last person leaves. Every query includes the ticket's company:
   `WHERE "id" = $1 AND "organizationId" = $2`.
5. **HTML copy.** The app also saves an HTML copy to `Notebook.content`, which is used for previews and when live
   editing is off.

When a notebook created before v1 is opened for the first time, its saved HTML becomes the starting point of the
shared document.

**Verified end to end** against Postgres with the real migrations:

- two editors see each other's changes;
- the document is saved and reloads;
- tickets from another company, signed with the wrong secret, or naming a different notebook are all refused.

## Without the service

If `NEXT_PUBLIC_REALTIME_URL` is empty, the wiki still works and shows "live editing off". Content is saved as HTML,
as before. If two people edit the same notebook at the same time in this mode, the last save wins.

## Run it locally

```bash
cd services/realtime
npm install
cp .env.example .env      # DATABASE_URL (same database as the app), REALTIME_SECRET (32+ characters)
npm run dev               # ws://localhost:1234, health at http://localhost:1234/health
```

In the app's `.env`, set `NEXT_PUBLIC_REALTIME_URL=ws://localhost:1234` and use the same `REALTIME_SECRET`.
`npm test` runs the ticket tests, and `npm run build` compiles to `dist/`.

## Configuration

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | The same database as the app. A pooled URL is fine. |
| `REALTIME_SECRET` | yes | Same value as the app; at least 32 characters |
| `PORT` | no | Default 1234 |
| `ALLOWED_ORIGINS` | recommended | The app's origin(s), comma-separated, e.g. `https://app.example.com`. Other origins are refused. |
| `REDIS_URL` | only with 2+ instances | Lets instances share live updates |
| `PG_POOL_MAX` | no | Database connections per instance (default 5) |
| `MAX_MESSAGE_BYTES` | no | Largest WebSocket message accepted (default 4 MB) |
| `RECHECK_SECONDS` | no | How often expired tickets are checked again (default 60) |

## Deploy

Use the included `Dockerfile` on any host that keeps a container running and supports WebSockets, such as Railway,
Fly.io or Render. Then:

1. Give the service a public `https` domain. The app connects to it as `wss://<domain>`.
2. Set `NEXT_PUBLIC_REALTIME_URL=wss://<domain>` in the app's environment and redeploy the app.
   `NEXT_PUBLIC_*` values are built into the browser code.
3. Point your uptime monitor at `https://<domain>/health`.

One small instance is enough for v1. To run more than one, set `REDIS_URL` on all of them and put them behind a
load balancer that supports WebSockets.

## Security notes

- **Rotating the secret:** change `REALTIME_SECRET` in both places. Open editors reconnect with new tickets.
- **Removing access:** a ticket is checked when a connection opens, and checked again against the database when it
  expires (tickets last 10 minutes; the service looks for expired ones every `RECHECK_SECONDS`, default 60). A
  deactivated person, a suspended company or a deleted notebook is disconnected within about 11 minutes, and
  can't reconnect.
- **Scope:** a ticket can't be used for another notebook or another company.
