/**
 * QA round trip for scripts/db/reencrypt-secrets.ts on a DISPOSABLE database.
 *
 *   --phase=seed   writes one environment ("QA reencrypt env") whose variables cover every
 *                  stored format (v1 with the configured key, v1 with the public dev key,
 *                  plaintext, v2, v2 bound to another key, undecryptable), plus a Google
 *                  connection token in v1/dev-key format (only if the company has none).
 *   --phase=check  reads the variables back THROUGH THE APP (server action, admin session)
 *                  and the token through decryptValue, and compares with the plaintexts.
 *                  Also prints the stored format of every row.
 *   --phase=clean  removes what seed created.
 *
 * Run seed → check → reencrypt-secrets (dry run / --apply) → check.
 * Needs the SAME ENCRYPTION_KEY as the running dev server.
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db>  ENCRYPTION_KEY=<throwaway>
 *   QA_BASE_URL=http://localhost:3100  NEXT_DIST_DIR=.next-check  QA_PASSWORD=<seed temp password>
 */
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { DECRYPTION_FAILED, decryptValue, encryptV1ForTests, encryptValue, envVarAad } from "@/lib/encryption";

const DB = process.env.DATABASE_URL ?? "";
const host = (() => { try { return new URL(DB).hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) { console.error(`Refusing: DATABASE_URL host "${host}" is not local.`); process.exit(2); }
const KEY = process.env.ENCRYPTION_KEY;
if (!KEY) { console.error("Set ENCRYPTION_KEY (the dev server's throwaway key)."); process.exit(2); }
const BASE = process.env.QA_BASE_URL ?? "http://localhost:3100";
const DIST = process.env.NEXT_DIST_DIR ?? ".next";
const PASSWORD = process.env.QA_PASSWORD ?? "";
const phase = process.argv.find((a) => a.startsWith("--phase="))?.slice(8) ?? "check";
const FALLBACK_KEY = "fallback_development_key_32_bytes_!";
const ENV_NAME = "QA reencrypt env";
const GOOGLE_TOKEN = "qa-google-refresh-token";

const db = new PrismaClient();
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => { if (!ok) fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };

type Jar = Map<string, string>;
const cookie = (j: Jar) => [...j].map(([k, v]) => `${k}=${v}`).join("; ");
const keep = (j: Jar, r: Response) => { for (const c of r.headers.getSetCookie()) { const [kv] = c.split(";"); const i = kv.indexOf("="); j.set(kv.slice(0, i), kv.slice(i + 1)); } };
async function login(identifier: string): Promise<Jar> {
  const j: Jar = new Map();
  const r1 = await fetch(BASE + "/api/auth/csrf"); keep(j, r1);
  const { csrfToken } = (await r1.json()) as { csrfToken: string };
  const r2 = await fetch(BASE + "/api/auth/callback/credentials", { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(j) }, body: new URLSearchParams({ csrfToken, identifier, password: PASSWORD }) });
  keep(j, r2);
  if (![...j.keys()].some((k) => k.includes("session-token"))) throw new Error(`login failed for ${identifier}`);
  return j;
}
function actionId(name: string): string {
  const m = JSON.parse(fs.readFileSync(path.join(DIST, "server", "server-reference-manifest.json"), "utf8")) as { node: Record<string, { workers: Record<string, { moduleId: string }> }> };
  for (const v of Object.values(m.node)) for (const w of Object.values(v.workers)) {
    const q = decodeURIComponent(w.moduleId.split("actions=")[1] ?? "").split("&__client_imported__")[0];
    if (!q) continue;
    for (const [, acts] of JSON.parse(q) as [string, { id: string; exportedName: string }[]][]) for (const a of acts) if (a.exportedName === name) return a.id;
  }
  throw new Error(`${name} not in the manifest; open /environments once first`);
}

// key → [stored value builder, value the app must show]
function fixtures(envId: string): Record<string, [string, string]> {
  return {
    V1_REAL_KEY: [encryptV1ForTests("v1-real", KEY!), "v1-real"],
    V1_DEV_KEY: [encryptV1ForTests("v1-dev", FALLBACK_KEY), "v1-dev"],
    PLAINTEXT: ["plain-legacy-value", "plain-legacy-value"],
    V2_OK: [encryptValue("v2-ok", envVarAad(envId, "V2_OK")), "v2-ok"],
    V2_SWAPPED: [encryptValue("swapped", envVarAad(envId, "SOME_OTHER_KEY")), DECRYPTION_FAILED],
    V1_UNKNOWN_KEY: [encryptV1ForTests("lost", "some-key-nobody-has-0123456789"), DECRYPTION_FAILED],
  };
}

async function main() {
  const admin = await db.user.findUniqueOrThrow({ where: { username: "admin" } });
  const org = admin.organizationId;
  if (phase === "clean") {
    await db.environment.deleteMany({ where: { organizationId: org, name: ENV_NAME } });
    await db.googleConnection.deleteMany({ where: { organizationId: org, email: "qa-reencrypt@example.test" } });
    console.log("cleaned");
    return;
  }
  if (phase === "seed") {
    await db.environment.deleteMany({ where: { organizationId: org, name: ENV_NAME } });
    const project = await db.project.findFirstOrThrow({ where: { organizationId: org } });
    const env = await db.environment.create({ data: { organizationId: org, name: ENV_NAME, projectId: project.id, createdById: admin.id } });
    for (const [key, [value]] of Object.entries(fixtures(env.id))) {
      await db.environmentVariable.create({ data: { organizationId: org, environmentId: env.id, key, value } });
    }
    if (!(await db.googleConnection.findUnique({ where: { organizationId: org } }))) {
      await db.googleConnection.create({ data: { organizationId: org, email: "qa-reencrypt@example.test", refreshTokenEnc: encryptV1ForTests(GOOGLE_TOKEN, FALLBACK_KEY), scope: "qa", connectedById: admin.id } });
    }
    console.log(`seeded environment ${env.id}`);
    return;
  }
  // check
  const env = await db.environment.findFirstOrThrow({ where: { organizationId: org, name: ENV_NAME }, include: { variables: true } });
  const want = fixtures(env.id);
  const fmt = (v: string) => (v.startsWith("v2:") ? "v2" : v.split(":").length === 4 ? "v1" : "plaintext");
  console.log("stored formats:", Object.fromEntries(env.variables.map((v) => [v.key, fmt(v.value)])));
  const j = await login("admin");
  await fetch(BASE + "/environments", { headers: { cookie: cookie(j) } });
  const res = await fetch(BASE + "/overview", { method: "POST", headers: { "Next-Action": actionId("getEnvironmentVariables"), Origin: BASE, "Content-Type": "text/plain;charset=UTF-8", Accept: "text/x-component", cookie: cookie(j) }, body: JSON.stringify([env.id]) });
  const line = (await res.text()).split("\n").find((l) => l.startsWith("1:")) ?? "";
  const got = JSON.parse(line.slice(2) || "null") as { key: string; value: string }[] | null;
  check("app returned the variables", Array.isArray(got), line.slice(0, 120));
  for (const [key, [, expected]] of Object.entries(want)) {
    const v = got?.find((x) => x.key === key)?.value;
    check(`app reads ${key}`, v === expected, `got ${JSON.stringify(v)}`);
  }
  const conn = await db.googleConnection.findUnique({ where: { organizationId: org } });
  if (conn?.email === "qa-reencrypt@example.test") {
    check("Google token decrypts", decryptValue(conn.refreshTokenEnc) === GOOGLE_TOKEN, `format ${fmt(conn.refreshTokenEnc)}`);
  }
}

main()
  .catch((e) => { console.error(e); fail++; })
  .finally(async () => { await db.$disconnect(); process.exit(fail ? 1 : 0); });
