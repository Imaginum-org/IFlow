/**
 * Re-encrypts stored secrets in the current format (v2, see src/lib/encryption.ts):
 *   - EnvironmentVariable.value   (bound to its environment and key)
 *   - GoogleConnection.refreshTokenEnc
 *
 * Fixes two things: legacy v1 values cost ~150 ms of CPU each to read, and values
 * that were written with the public development key (or never encrypted) are not
 * really protected. Values that fail to decrypt are reported and left untouched.
 *
 *   pnpm tsx scripts/db/reencrypt-secrets.ts            # dry run (default): report only
 *   pnpm tsx scripts/db/reencrypt-secrets.ts --apply    # rewrite
 *
 * Needs the production ENCRYPTION_KEY in the environment. Running it against
 * production needs the owner's approval; take a backup or a Neon branch first.
 * Each row is updated only if its stored value is still the one that was read.
 * After it reports 0 fallback/plaintext values, set ENCRYPTION_LEGACY_FALLBACK=off.
 */
import { basePrisma } from "@/lib/db/base";
import { describeDbTarget } from "@/lib/db/target";
import { decryptWithInfo, encryptValue, envVarAad, isCurrentFormat } from "@/lib/encryption";

const apply = process.argv.includes("--apply");

type Tally = Record<string, number>;
const bump = (t: Tally, k: string) => (t[k] = (t[k] ?? 0) + 1);

async function main() {
  // First line: which database this run touches (host/db only, never credentials).
  const target = describeDbTarget(process.env.DATABASE_URL);
  console.log(`Target DB: ${target}`);
  if (apply) console.log(`WRITING to ${target}`);
  if (!process.env.ENCRYPTION_KEY) throw new Error("Set ENCRYPTION_KEY (the production value) first.");
  console.log(`Re-encrypt secrets: ${apply ? "APPLY" : "dry run (no writes)"}\n`);

  // Platform-wide maintenance: basePrisma on purpose. Every update is keyed by id and the old value.
  const vars = await basePrisma.environmentVariable.findMany({ select: { id: true, environmentId: true, key: true, value: true } });
  const envTally: Tally = {};
  let envRewritten = 0;
  for (const v of vars) {
    const aad = envVarAad(v.environmentId, v.key);
    if (isCurrentFormat(v.value)) {
      bump(envTally, decryptWithInfo(v.value, aad).via === "v2" ? "v2 (ok)" : "v2 (unreadable with this key/AAD)");
      continue;
    }
    const r = decryptWithInfo(v.value, aad);
    bump(envTally, r.via);
    if (r.via === "failed" || !apply) continue;
    const res = await basePrisma.environmentVariable.updateMany({
      where: { id: v.id, value: v.value },
      data: { value: encryptValue(r.value, aad) },
    });
    envRewritten += res.count;
  }
  console.log(`EnvironmentVariable: ${vars.length} rows`, envTally, apply ? `→ rewritten ${envRewritten}` : "");

  const conns = await basePrisma.googleConnection.findMany({ select: { id: true, organizationId: true, refreshTokenEnc: true } });
  const gTally: Tally = {};
  let gRewritten = 0;
  for (const c of conns) {
    if (isCurrentFormat(c.refreshTokenEnc)) {
      bump(gTally, decryptWithInfo(c.refreshTokenEnc).via === "v2" ? "v2 (ok)" : "v2 (unreadable with this key)");
      continue;
    }
    const r = decryptWithInfo(c.refreshTokenEnc);
    bump(gTally, r.via);
    if (r.via === "failed" || !apply) continue;
    const res = await basePrisma.googleConnection.updateMany({
      where: { id: c.id, organizationId: c.organizationId, refreshTokenEnc: c.refreshTokenEnc },
      data: { refreshTokenEnc: encryptValue(r.value) },
    });
    gRewritten += res.count;
  }
  console.log(`GoogleConnection:    ${conns.length} rows`, gTally, apply ? `→ rewritten ${gRewritten}` : "");

  if (!apply) console.log("\nDry run only. Re-run with --apply (owner approval + backup first).");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => basePrisma.$disconnect());
