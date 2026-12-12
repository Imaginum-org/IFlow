import { basePrisma } from "@/lib/db/base";
import { hashToken } from "@/lib/tokens";
import { orgAllowsSignIn } from "@/lib/auth";
import { logoPath } from "@/lib/branding";

export type InvitePreview =
  | { ok: true; email: string; orgName: string; inviterName: string; role: string; logoUrl: string | null; brandColor: string | null }
  | { ok: false; reason: "invalid" | "expired" | "used" | "revoked" | "workspace_unavailable" };

/** Read-only check for the /invite/[token] page. Does not consume the invite. */
export async function getInvitePreview(token: string): Promise<InvitePreview> {
  if (!token || token.length < 20 || token.length > 200) return { ok: false, reason: "invalid" };
  const inv = await basePrisma.invitation.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      organization: { select: { id: true, name: true, status: true, logoVersion: true, brandColor: true } },
      invitedBy: { select: { displayName: true } },
    },
  });
  if (!inv) return { ok: false, reason: "invalid" };
  if (inv.revokedAt) return { ok: false, reason: "revoked" };
  if (inv.acceptedAt) return { ok: false, reason: "used" };
  if (inv.expiresAt < new Date()) return { ok: false, reason: "expired" };
  if (!orgAllowsSignIn(inv.organization.status)) return { ok: false, reason: "workspace_unavailable" };
  return {
    ok: true,
    email: inv.email,
    orgName: inv.organization.name,
    inviterName: inv.invitedBy?.displayName ?? "The IFlow team",
    role: inv.role,
    logoUrl: logoPath(inv.organization.id, inv.organization.logoVersion),
    brandColor: inv.organization.brandColor,
  };
}
