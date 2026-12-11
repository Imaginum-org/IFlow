/**
 * Deletes sign-in links that expired long ago (BE-27):
 *   - AuthToken rows (password reset, email confirmation), used or not
 *   - Invitation rows, accepted, revoked or never used
 * whose expiresAt is more than --days (default 30) in the past. Recent rows are
 * kept so support can still see "your link expired" cases.
 *
 *   npx tsx scripts/db/purge-expired-tokens.ts                # dry run (default): counts only
 *   npx tsx scripts/db/purge-expired-tokens.ts --days=90      # older cut-off
 *   npx tsx scripts/db/purge-expired-tokens.ts --org=<slug>   # one company
 *   npx tsx scripts/db/purge-expired-tokens.ts --apply        # delete
 *
 * Uses basePrisma with an explicit company condition on every query
 * (docs/MULTI_TENANCY.md): Invitation by organizationId, AuthToken (which has no
 * organizationId) by its user's organizationId. Only hashes of the tokens are
 * stored, and none are printed. Safe to run repeatedly (e.g. a weekly cron).
 * Against production: owner approval first.
 */
import { basePrisma } from "@/lib/db/base";
import { describeDbTarget } from "@/lib/db/target";

const DAY_MS = 24 * 60 * 60 * 1000;
const args = process.argv.slice(2);
const apply = args.includes("--apply");
const orgSlug = args.find((a) => a.startsWith("--org="))?.slice("--org=".length);
const daysArg = args.find((a) => a.startsWith("--days="))?.slice("--days=".length);
const days = daysArg === undefined ? 30 : Number(daysArg);

async function main() {
  // First line: which database this run touches (host/db only, never credentials).
  const target = describeDbTarget(process.env.DATABASE_URL);
  console.log(`Target DB: ${target}`);
  if (!Number.isInteger(days) || days < 1 || days > 3650) throw new Error(`--days must be a whole number from 1 to 3650 (got "${daysArg}")`);
  if (apply) console.log(`WRITING to ${target}`);

  const cutoff = new Date(Date.now() - days * DAY_MS);
  console.log(`Purge links that expired before ${cutoff.toISOString()} (${days} days ago): ${apply ? "APPLY (deletes rows)" : "dry run (no writes)"}\n`);

  const orgs = await basePrisma.organization.findMany({
    where: orgSlug ? { slug: orgSlug } : {},
    select: { id: true, slug: true, name: true },
    orderBy: { createdAt: "asc" },
  });
  if (orgSlug && orgs.length === 0) throw new Error(`No organization with slug "${orgSlug}"`);

  let totalTokens = 0;
  let totalInvites = 0;
  for (const org of orgs) {
    const tokenWhere = { user: { organizationId: org.id }, expiresAt: { lt: cutoff } };
    const inviteWhere = { organizationId: org.id, expiresAt: { lt: cutoff } };
    const [tokens, invites] = await Promise.all([
      basePrisma.authToken.count({ where: tokenWhere }),
      basePrisma.invitation.count({ where: inviteWhere }),
    ]);
    if (tokens === 0 && invites === 0) continue;
    console.log(`■ ${org.name} (${org.slug}): ${tokens} auth tokens, ${invites} invitations`);

    if (apply) {
      const [t, i] = await basePrisma.$transaction([
        basePrisma.authToken.deleteMany({ where: tokenWhere }),
        basePrisma.invitation.deleteMany({ where: inviteWhere }),
      ]);
      console.log(`  ✓ deleted ${t.count} auth tokens, ${i.count} invitations`);
      totalTokens += t.count;
      totalInvites += i.count;
    } else {
      totalTokens += tokens;
      totalInvites += invites;
    }
  }

  console.log(`\n${apply ? "Deleted" : "Would delete"} ${totalTokens} auth tokens and ${totalInvites} invitations across ${orgs.length} companies.`);
  if (!apply) console.log("Dry run only. Re-run with --apply to delete.");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => basePrisma.$disconnect());
