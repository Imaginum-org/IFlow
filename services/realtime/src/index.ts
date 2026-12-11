/**
 * IFlow realtime service.
 *
 * Live collaborative editing for the wiki over WebSockets (Hocuspocus/Yjs).
 * The web app hands the browser a 10-minute ticket for ONE document of ONE
 * company (GET /api/realtime/token); this service verifies it and keeps the
 * document's state in Postgres. Run several instances behind a load balancer
 * by setting REDIS_URL.
 *
 *   DATABASE_URL     postgres connection string (same database as the app)
 *   REALTIME_SECRET  shared with the web app, 32+ characters
 *   PORT             default 1234
 *   REDIS_URL        optional, for more than one instance
 *   ALLOWED_ORIGINS  optional, comma-separated (e.g. https://app.example.com)
 *   MAX_MESSAGE_BYTES  optional, largest WebSocket message accepted (default 4 MB)
 *   RECHECK_SECONDS  optional, how often expired tickets are re-validated (default 60)
 */
import { Server, type Extension } from "@hocuspocus/server";
import { Database } from "@hocuspocus/extension-database";
import { Redis } from "@hocuspocus/extension-redis";
import { NotebookStore } from "./store.js";
import { afterRecheck, needsRecheck, parseDocumentName, verifyRealtimeToken, type RecheckResult } from "./token.js";

// Local development reads .env when it exists; in production the host passes real environment variables.
try {
  process.loadEnvFile();
} catch {
  // No .env file (or Node older than 20.12): use the environment as is.
}

const env = (k: string) => process.env[k]?.trim() || undefined;
const DATABASE_URL = env("DATABASE_URL");
const SECRET = env("REALTIME_SECRET");
if (!DATABASE_URL) throw new Error("DATABASE_URL is required");
if (!SECRET || SECRET.length < 32) throw new Error("REALTIME_SECRET is required (32+ characters, same value as the web app)");
const PORT = Number(env("PORT") ?? 1234);
const ALLOWED_ORIGINS = (env("ALLOWED_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const MAX_MESSAGE_BYTES = Number(env("MAX_MESSAGE_BYTES") ?? 4 * 1024 * 1024);
const RECHECK_SECONDS = Number(env("RECHECK_SECONDS") ?? 60);
/** After a successful recheck, a connection stays valid this long (same as a ticket). */
const VALIDITY_SECONDS = 10 * 60;

const log = (level: "info" | "warn" | "error", msg: string, extra: Record<string, unknown> = {}) =>
  console[level](JSON.stringify({ level, msg, service: "iflow-realtime", at: new Date().toISOString(), ...extra }));

const store = new NotebookStore(DATABASE_URL);
/** documentName → organization, fixed by the first verified ticket for that document. */
const docOrg = new Map<string, string>();

/** Per-connection context. `validUntil` (seconds) starts as the ticket's expiry and moves on after each recheck. */
type Ctx = { userId: string; orgId: string; name: string; documentName: string; validUntil: number };

const extensions: Extension[] = [
  new Database({
    fetch: async ({ documentName }) => {
      const parsed = parseDocumentName(documentName);
      const orgId = docOrg.get(documentName);
      if (!parsed || !orgId) throw new Error("unknown document");
      return store.load(parsed.id, orgId);
    },
    store: async ({ documentName, state }) => {
      const parsed = parseDocumentName(documentName);
      const orgId = docOrg.get(documentName);
      if (!parsed || !orgId) return;
      try {
        await store.save(parsed.id, orgId, state);
      } catch (err) {
        log("error", "store failed", { documentName, error: err instanceof Error ? err.message : String(err) });
        throw err;
      }
    },
  }),
];
const redisUrl = env("REDIS_URL");
if (redisUrl) {
  const u = new URL(redisUrl);
  extensions.push(
    new Redis({
      host: u.hostname,
      port: Number(u.port || 6379),
      options: { username: u.username || undefined, password: u.password ? decodeURIComponent(u.password) : undefined, tls: u.protocol === "rediss:" ? {} : undefined },
    }),
  );
}

const server = Server.configure({
  name: "iflow-realtime",
  port: PORT,
  quiet: true,
  // Save at most every 2 s while people type, and at least every 10 s.
  debounce: 2000,
  maxDebounce: 10000,
  extensions,

  async onConnect({ request }) {
    const origin = request.headers.origin;
    if (ALLOWED_ORIGINS.length && (!origin || !ALLOWED_ORIGINS.includes(origin))) throw new Error("origin not allowed");
  },

  async onAuthenticate({ token, documentName }): Promise<Ctx> {
    try {
      const claims = verifyRealtimeToken(token, SECRET);
      if (claims.doc !== documentName) throw new Error("ticket is for another document");
      const parsed = parseDocumentName(documentName);
      if (!parsed) throw new Error("unknown document");
      const known = docOrg.get(documentName);
      if (known && known !== claims.org) throw new Error("organization mismatch");
      if (!known) {
        if (!(await store.exists(parsed.id, claims.org))) throw new Error("document not found");
        docOrg.set(documentName, claims.org);
      }
      return { userId: claims.sub, orgId: claims.org, name: claims.name, documentName, validUntil: claims.exp };
    } catch (err) {
      log("warn", "authentication refused", { documentName, reason: err instanceof Error ? err.message : String(err) });
      throw err;
    }
  },

  async afterUnloadDocument({ documentName }) {
    docOrg.delete(documentName);
  },

  async onRequest({ request, response }) {
    if (request.url === "/health") {
      try {
        await store.ping();
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ ok: true, documents: server.getDocumentsCount(), connections: server.getConnectionsCount() }));
      } catch {
        response.writeHead(503, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ ok: false }));
      }
      // Stop Hocuspocus' default "Welcome" response.
      throw null;
    }
  },
});

// ws closes a connection that sends a larger message (close code 1009).
await server.listen(null, null, { maxPayload: MAX_MESSAGE_BYTES });
log("info", `listening on :${PORT}`, { redis: !!redisUrl, maxMessageBytes: MAX_MESSAGE_BYTES, recheckSeconds: RECHECK_SECONDS });

/**
 * Tickets are checked only when a connection opens, so re-validate connections whose
 * ticket (or last check) has expired: deactivated people, suspended companies and
 * deleted notebooks are disconnected within about RECHECK_SECONDS.
 */
async function recheckConnections() {
  const now = Math.floor(Date.now() / 1000);
  const due: { conn: { context: unknown; close: (e?: { code: number; reason: string }) => void }; ctx: Ctx }[] = [];
  for (const doc of server.documents.values()) {
    for (const conn of doc.getConnections()) {
      const ctx = conn.context as Ctx | undefined;
      if (!ctx || needsRecheck(ctx.validUntil, now)) due.push({ conn, ctx: ctx as Ctx });
    }
  }
  if (due.length === 0) return;
  const results = new Map<string, Promise<RecheckResult>>();
  for (const { ctx } of due) {
    const parsed = ctx ? parseDocumentName(ctx.documentName) : null;
    const key = ctx ? `${ctx.userId}|${ctx.orgId}|${ctx.documentName}` : "missing";
    if (results.has(key)) continue;
    results.set(
      key,
      !ctx || !parsed
        ? Promise.resolve<RecheckResult>("revoked")
        : store.accessStillValid(ctx.userId, ctx.orgId, parsed.id).then(
            (ok): RecheckResult => (ok ? "ok" : "revoked"),
            (err): RecheckResult => {
              log("error", "access recheck failed", { error: err instanceof Error ? err.message : String(err) });
              return "error";
            },
          ),
    );
  }
  for (const { conn, ctx } of due) {
    const key = ctx ? `${ctx.userId}|${ctx.orgId}|${ctx.documentName}` : "missing";
    const decision = afterRecheck(await results.get(key)!, now, VALIDITY_SECONDS);
    if (decision.keep) ctx.validUntil = decision.validUntil;
    else {
      log("info", "closing connection", { documentName: ctx?.documentName, userId: ctx?.userId, reason: decision.reason });
      conn.close({ code: 4401, reason: decision.reason });
    }
  }
}
const recheckTimer = setInterval(() => {
  recheckConnections().catch((err) => log("error", "recheck loop failed", { error: err instanceof Error ? err.message : String(err) }));
}, RECHECK_SECONDS * 1000);
recheckTimer.unref();

const shutdown = async () => {
  clearInterval(recheckTimer);
  await server.destroy();
  await store.close();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
