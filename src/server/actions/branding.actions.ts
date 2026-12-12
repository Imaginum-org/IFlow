"use server";

import { createHash } from "node:crypto";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { audit } from "@/lib/audit";
import { log } from "@/lib/log";
import { rateLimit } from "@/lib/rate-limit";
import { revalidateBrandingCache } from "@/lib/cached";
import { companyNameProblem, detectLogoType, logoPath, logoProblem, normalizeBrandColor, type Branding } from "@/lib/branding";

type Result<T> = { success: true; data: T } | { success: false; error: string };

/**
 * Workspace branding, Admins only: the company name, its logo (PNG, JPEG or WebP up to
 * 512 KB, checked by its bytes) and an optional colour. Sent as FormData:
 *   name, brandColor ("" = IFlow's default), logo (File, optional), removeLogo ("1").
 * Plan, status and seats stay with IFlow staff (the scoped client drops them anyway).
 */
export async function updateWorkspaceBranding(form: FormData): Promise<Result<Branding>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    if (session.user.role !== "ADMIN") return { success: false, error: "Only workspace admins can change the company's name and logo" };
    if (!(await rateLimit(`branding:${session.user.orgId}`, 20, 60 * 60_000)).ok) {
      return { success: false, error: "Too many changes in an hour. Try again later." };
    }

    const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ");
    const nameProblem = companyNameProblem(name);
    if (nameProblem) return { success: false, error: nameProblem };

    const colorInput = String(form.get("brandColor") ?? "").trim();
    const brandColor = colorInput ? normalizeBrandColor(colorInput) : null;
    if (colorInput && !brandColor) return { success: false, error: "Pick a colour like #2563EB" };

    const removeLogo = form.get("removeLogo") === "1";
    const file = form.get("logo");
    let logo: { bytes: Buffer; type: string; version: string } | null = null;
    if (file && typeof file === "object" && "arrayBuffer" in file && (file as File).size > 0) {
      const bytes = Buffer.from(await (file as File).arrayBuffer());
      const problem = logoProblem(bytes);
      if (problem) return { success: false, error: problem };
      logo = { bytes, type: detectLogoType(bytes)!, version: createHash("sha256").update(bytes).digest("hex").slice(0, 12) };
    }

    const orgId = session.user.orgId;
    const before = await prisma.organization.findFirst({ select: { name: true, logoVersion: true, brandColor: true } });
    if (!before) return { success: false, error: "Workspace not found" };

    let logoVersion = before.logoVersion;
    if (logo) {
      await prisma.organizationLogo.upsert({
        where: { organizationId: orgId },
        create: { contentType: logo.type, data: logo.bytes },
        update: { contentType: logo.type, data: logo.bytes },
      });
      logoVersion = logo.version;
    } else if (removeLogo) {
      await prisma.organizationLogo.deleteMany({});
      logoVersion = null;
    }

    await prisma.organization.update({ where: { id: orgId }, data: { name, brandColor, logoVersion } });
    await revalidateBrandingCache();
    await audit({
      actorId: session.user.id,
      action: "workspace.branding_changed",
      targetType: "Organization",
      targetId: orgId,
      meta: {
        ...(before.name !== name ? { nameFrom: before.name, nameTo: name } : {}),
        ...(before.brandColor !== brandColor ? { colorTo: brandColor } : {}),
        ...(logo ? { logo: "uploaded" } : removeLogo ? { logo: "removed" } : {}),
      },
    });
    return { success: true, data: { name, brandColor, logoUrl: logoPath(orgId, logoVersion) } };
  } catch (error) {
    log.error("branding.update_failed", { error });
    return { success: false, error: "Couldn't save the workspace settings" };
  }
}
