/**
 * GitHub → IFlow webhooks for the IFlow GitHub App (docs/GITHUB.md). Every delivery is signed
 * with GITHUB_APP_WEBHOOK_SECRET; anything unsigned or wrongly signed is refused. A delivery
 * finds its company through `installation.id` (GithubInstallation); deliveries for an
 * installation no company has connected are acknowledged and dropped.
 */
import { NextResponse, type NextRequest } from "next/server";
import { orgAllowsSignIn } from "@/lib/auth";
import { basePrisma } from "@/lib/db/base";
import { withOrg } from "@/lib/prisma";
import { githubAppConfig, verifyWebhookSignature } from "@/lib/github-app/client";
import { handleGithubEvent } from "@/lib/github-app/webhook";
import { log, logId } from "@/lib/log";

export const dynamic = "force-dynamic";
const MAX_BODY = 5 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const cfg = githubAppConfig();
  if (!cfg) return NextResponse.json({ error: "GitHub isn't set up on this server" }, { status: 404 });
  const body = await req.text();
  if (body.length > MAX_BODY) return NextResponse.json({ error: "too large" }, { status: 413 });
  if (!verifyWebhookSignature(cfg.webhookSecret, body, req.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ error: "bad signature" }, { status: 401 });
  }
  const event = req.headers.get("x-github-event") ?? "";
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(body) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const installationId = (payload.installation as { id?: unknown } | undefined)?.id;
  if (event === "ping" || typeof installationId !== "number") return NextResponse.json({ ok: true, result: "pong" });

  const inst = await basePrisma.githubInstallation.findUnique({
    where: { installationId: String(installationId) },
    select: { id: true, organizationId: true, accountLogin: true, suspendedAt: true, organization: { select: { status: true } } },
  });
  if (!inst) return NextResponse.json({ ok: true, result: "not connected" }, { status: 202 });
  if (inst.suspendedAt && event !== "installation") return NextResponse.json({ ok: true, result: "suspended" }, { status: 202 });
  // A suspended or closed workspace (e.g. waiting to be deleted) takes no updates.
  if (!orgAllowsSignIn(inst.organization.status) && event !== "installation") return NextResponse.json({ ok: true, result: "workspace closed" }, { status: 202 });

  try {
    const result = await withOrg(inst.organizationId, () => handleGithubEvent(event, payload, inst));
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    // 500 makes GitHub show the failure; deliveries can be redelivered from the app's settings.
    log.error("github.webhook_failed", { error, event, org: logId(inst.organizationId) });
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
