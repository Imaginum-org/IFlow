/**
 * QA check for scripts/db/purge-expired-tokens.ts on a DISPOSABLE, SEEDED local DB
 * (two companies: imaginum, acme-demo). Seeds, per company, AuthTokens and Invitations
 * that expired 40 days ago (old), 2 days ago (recent) and expire in 5 days (live), then:
 *   - dry run: first line names the local target, nothing is deleted
 *   - --org=acme-demo --apply: only Acme's OLD rows go
 *   - --apply: Imaginum's OLD rows go; recent and live rows stay everywhere
 *
 *   DATABASE_URL=postgresql://...@127.0.0.1:<port>/<db> npx tsx scripts/qa/purge-tokens-check.ts
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const url = process.env.DATABASE_URL ?? "";
const host = (() => { try { return new URL(url).hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost", "::1"].includes(host)) { console.error(`Refusing: DATABASE_URL host "${host}" is not local.`); process.exit(2); }

const db = new PrismaClient();
let pass = 0, fail = 0;
const check = (name: string, ok: boolean, detail = "") => { ok ? pass++ : fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`); };
const DAY = 86_400_000;
const AGES = { old: -40, recent: -2, live: 5 } as const;
const MARK = "qa-purge-";

function run(...args: string[]): string {
  return execFileSync(process.execPath, [require.resolve("tsx/cli"), "scripts/db/purge-expired-tokens.ts", ...args], { env: process.env, encoding: "utf8" });
}

async function counts() {
  const out: Record<string, number> = {};
  for (const org of ["org_imaginum", "org_acme_demo"]) for (const [age, d] of Object.entries(AGES)) {
    const exp = new Date(Date.now() + d * DAY);
    const win = { gte: new Date(exp.getTime() - DAY / 2), lte: new Date(exp.getTime() + DAY / 2) };
    out[`${org}:tok:${age}`] = await db.authToken.count({ where: { email: { startsWith: MARK }, user: { organizationId: org }, expiresAt: win } });
    out[`${org}:inv:${age}`] = await db.invitation.count({ where: { email: { startsWith: MARK }, organizationId: org, expiresAt: win } });
  }
  return out;
}

async function main() {
  await db.authToken.deleteMany({ where: { email: { startsWith: MARK } } });
  await db.invitation.deleteMany({ where: { email: { startsWith: MARK } } });
  for (const org of ["org_imaginum", "org_acme_demo"]) {
    const user = await db.user.findFirstOrThrow({ where: { organizationId: org } });
    for (const [age, d] of Object.entries(AGES)) for (let i = 0; i < 2; i++) {
      const expiresAt = new Date(Date.now() + d * DAY);
      await db.authToken.create({ data: { userId: user.id, purpose: "RESET_PASSWORD", email: `${MARK}${age}@example.test`, tokenHash: randomBytes(32).toString("hex"), expiresAt } });
      await db.invitation.create({ data: { organizationId: org, email: `${MARK}${age}-${i}@example.test`, tokenHash: randomBytes(32).toString("hex"), expiresAt } });
    }
  }
  const seeded = await counts();
  check("seeded 2 tokens + 2 invites per company per age", Object.values(seeded).every((n) => n === 2), JSON.stringify(seeded));

  const dry = run();
  const first = dry.split("\n")[0];
  check("dry run: first line names the scratch target (local host, no password)", /^Target DB: .*(127\.0\.0\.1|localhost)/.test(first) && !first.includes("qa_local_only"), first);
  check("dry run: says it is a dry run", /dry run \(no writes\)/.test(dry) && /Would delete/.test(dry));
  check("dry run: deletes nothing", JSON.stringify(await counts()) === JSON.stringify(seeded));

  const one = run("--org=acme-demo", "--apply");
  const afterOne = await counts();
  check("--org=acme-demo --apply: WRITING line names the target", /WRITING to .*(127\.0\.0\.1|localhost)/.test(one), one.split("\n")[1]);
  check("--org=acme-demo --apply: Acme's old rows deleted", afterOne["org_acme_demo:tok:old"] === 0 && afterOne["org_acme_demo:inv:old"] === 0);
  check("--org=acme-demo --apply: Imaginum untouched", ["old", "recent", "live"].every((a) => afterOne[`org_imaginum:tok:${a}`] === 2 && afterOne[`org_imaginum:inv:${a}`] === 2));
  check("--org=acme-demo --apply: Acme's recent and live rows kept", ["recent", "live"].every((a) => afterOne[`org_acme_demo:tok:${a}`] === 2 && afterOne[`org_acme_demo:inv:${a}`] === 2));
  check("--org output mentions only one company", !/imaginum/i.test(one.split("\n").filter((l) => l.startsWith("■")).join(" ")), one.split("\n").filter((l) => l.startsWith("■")).join(" | "));

  run("--apply");
  const afterAll = await counts();
  check("--apply: Imaginum's old rows deleted", afterAll["org_imaginum:tok:old"] === 0 && afterAll["org_imaginum:inv:old"] === 0);
  check("--apply: recently expired (2 days) and live rows kept in both companies", ["org_imaginum", "org_acme_demo"].every((o) => ["recent", "live"].every((a) => afterAll[`${o}:tok:${a}`] === 2 && afterAll[`${o}:inv:${a}`] === 2)), JSON.stringify(afterAll));

  let badDays = "";
  try { run("--days=0"); } catch (e) { badDays = String((e as { stderr?: string }).stderr ?? e); }
  check("--days=0 is refused", /--days must be/.test(badDays));
  let badOrg = "";
  try { run("--org=no-such-company", "--apply"); } catch (e) { badOrg = String((e as { stderr?: string }).stderr ?? e); }
  check("unknown --org is refused", /No organization with slug/.test(badOrg));

  await db.authToken.deleteMany({ where: { email: { startsWith: MARK } } });
  await db.invitation.deleteMany({ where: { email: { startsWith: MARK } } });
}

main().catch((e) => { console.error(e); fail++; }).finally(async () => { await db.$disconnect(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); });
