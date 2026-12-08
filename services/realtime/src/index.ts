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
 */
import { Server, type Extension } from "@hocuspocus/server";
import { Database } from "@hocuspocus/extension-database";
import { Redis } from "@hocuspocus/extension-redis";
import { NotebookStore } from "./store.js";
import { parseDocumentName, verifyRealtimeToken } from "./token.js";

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

const store = new NotebookStore(DATABASE_URL);
/** documentName → organization, fixed by the first verified ticket for that document. */
const docOrg = new Map<string, string>();

type Ctx = { userId: string; orgId: string; name: string };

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
      await store.save(parsed.id, orgId, state);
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
    return { userId: claims.sub, orgId: claims.org, name: claims.name };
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

await server.listen();
console.log(`iflow-realtime listening on :${PORT}${redisUrl ? " (redis fan-out on)" : ""}`);

const shutdown = async () => {
  await server.destroy();
  await store.close();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
