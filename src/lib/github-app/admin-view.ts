/** What Admin → GitHub shows: whether this server has the app set up, and the connected accounts. */
import { prisma } from "@/lib/prisma";
import { githubAppConfig, manageUrl } from "./client";

export type GithubAdminView = {
  configured: boolean;
  installations: { id: string; accountLogin: string; accountType: string; suspended: boolean; lastSyncedAt: string | null; manageUrl: string; items: number }[];
};

export async function githubAdminView(): Promise<GithubAdminView> {
  const configured = !!githubAppConfig();
  const rows = await prisma.githubInstallation.findMany({
    orderBy: { createdAt: "asc" },
    select: { id: true, installationId: true, accountLogin: true, accountType: true, suspendedAt: true, lastSyncedAt: true, _count: { select: { items: true } } },
  });
  return {
    configured,
    installations: rows.map((r) => ({
      id: r.id,
      accountLogin: r.accountLogin,
      accountType: r.accountType,
      suspended: !!r.suspendedAt,
      lastSyncedAt: r.lastSyncedAt?.toISOString() ?? null,
      manageUrl: manageUrl(r.accountType, r.accountLogin, r.installationId),
      items: r._count.items,
    })),
  };
}
