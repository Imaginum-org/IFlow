/**
 * Admin → GitHub → Connect: sends the admin to GitHub to install the IFlow app, with a signed
 * `state` naming their company. GitHub sends them back to /api/github/setup.
 */
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { githubAppConfig, installUrl, signInstallState } from "@/lib/github-app/client";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (session.user.role !== "ADMIN") return NextResponse.json({ error: "Only admins can connect GitHub" }, { status: 403 });
  const cfg = githubAppConfig();
  const secret = process.env.AUTH_SECRET;
  if (!cfg || !secret) return NextResponse.json({ error: "GitHub isn't set up on this server" }, { status: 404 });
  return NextResponse.redirect(installUrl(cfg, signInstallState(secret, session.user.orgId, session.user.id)));
}
