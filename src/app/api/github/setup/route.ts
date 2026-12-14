/**
 * GitHub's redirect after someone installs (or changes) the IFlow app:
 *   /api/github/setup?code=…&installation_id=…&setup_action=install|update&state=…
 *
 * Connects the installation to the admin's company only when all of these hold:
 *  - the admin is signed in, and the signed `state` names their company and them;
 *  - GitHub confirms, with that admin's own GitHub sign-in (`code`), that they can manage the
 *    installation: an installation id typed into a URL proves nothing;
 *  - no other IFlow company has connected that installation.
 * Then it loads recent pull requests and branches (backfill.ts) after answering.
 */
import { after, NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { basePrisma } from "@/lib/db/base";
import { prisma, withOrg } from "@/lib/prisma";
import { exchangeUserCode, getInstallation, githubAppConfig, readInstallState, userCanSeeInstallation } from "@/lib/github-app/client";
import { backfillInstallation } from "@/lib/github-app/backfill";
import { log, logId } from "@/lib/log";

export const dynamic = "force-dynamic";

const back = (req: NextRequest, result: string) => NextResponse.redirect(new URL(`/admin?github=${result}#github`, req.nextUrl.origin));

export async function GET(req: NextRequest) {
  const cfg = githubAppConfig();
  const secret = process.env.AUTH_SECRET;
  if (!cfg || !secret) return back(req, "not-configured");
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.redirect(new URL(`/login?callbackUrl=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`, req.nextUrl.origin));
  }
  if (session.user.role !== "ADMIN") return back(req, "admins-only");

  const p = req.nextUrl.searchParams;
  const installationId = p.get("installation_id") ?? "";
  const code = p.get("code") ?? "";
  const state = readInstallState(secret, p.get("state"));
  if (!/^\d{1,15}$/.test(installationId)) return back(req, "cancelled");
  if (!state || state.orgId !== session.user.orgId || state.userId !== session.user.id) return back(req, "expired");
  if (!code || code.length > 100) return back(req, "no-code");

  try {
    const userToken = await exchangeUserCode(cfg, code);
    if (!(await userCanSeeInstallation(userToken, installationId))) return back(req, "not-yours");
    const info = await getInstallation(cfg, installationId);

    const existing = await basePrisma.githubInstallation.findUnique({ where: { installationId }, select: { id: true, organizationId: true } });
    if (existing && existing.organizationId !== session.user.orgId) return back(req, "taken");
    const orgId = session.user.orgId;
    const row = await withOrg(orgId, async () => {
      const saved = existing
        ? await prisma.githubInstallation.update({
            where: { id: existing.id },
            data: { accountLogin: info.accountLogin, accountType: info.accountType, suspendedAt: info.suspended ? new Date() : null },
            select: { id: true, installationId: true },
          })
        : await prisma.githubInstallation.create({
            data: { installationId, accountLogin: info.accountLogin, accountType: info.accountType, connectedById: session.user.id },
            select: { id: true, installationId: true },
          });
      if (!existing) {
        await prisma.auditLog.create({
          data: { actorId: session.user.id, action: "github.connected", targetType: "GithubInstallation", targetId: saved.id, meta: { account: info.accountLogin } },
        });
      }
      return saved;
    });
    after(() =>
      withOrg(orgId, () => backfillInstallation(cfg, row)).catch((error) => log.error("github.backfill_failed", { error, org: logId(orgId) })),
    );
    return back(req, existing ? "updated" : "connected");
  } catch (error) {
    log.error("github.setup_failed", { error, org: logId(session.user.orgId) });
    return back(req, "failed");
  }
}
