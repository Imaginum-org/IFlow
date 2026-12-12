import { prismaFor } from "@/lib/prisma";
import { detectLogoType } from "@/lib/branding";

export const dynamic = "force-dynamic";

/**
 * GET /api/public/logo/<orgId>?v=<version>
 * A company's logo. Public on purpose: invite emails and the invite page show it to
 * people who aren't signed in yet, and a logo isn't secret. Only PNG, JPEG and WebP are
 * stored (checked by their bytes on upload and again here), served with a locked-down
 * Content-Security-Policy and nosniff. A matching version is cached for a year.
 */
export async function GET(req: Request, { params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  // Company ids are cuids, except the first ones made by migrations and seeds (like org_imaginum).
  if (!/^[A-Za-z0-9_-]{3,64}$/.test(orgId)) return new Response("Not found", { status: 404 });

  // Scoped to the company named in the address: this route can only ever read that one company's logo.
  const db = prismaFor(orgId);
  const [org, logo] = await Promise.all([
    db.organization.findFirst({ select: { logoVersion: true, status: true } }),
    db.organizationLogo.findFirst({ select: { data: true, contentType: true } }),
  ]);
  if (!org || !logo || !org.logoVersion || org.status === "CLOSED") return new Response("Not found", { status: 404 });

  const bytes = new Uint8Array(logo.data);
  const type = detectLogoType(bytes);
  if (!type || type !== logo.contentType) return new Response("Not found", { status: 404 });

  const asked = new URL(req.url).searchParams.get("v");
  return new Response(bytes, {
    headers: {
      "Content-Type": type,
      "Content-Length": String(bytes.length),
      "Cache-Control": asked === org.logoVersion ? "public, max-age=31536000, immutable" : "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "cross-origin",
    },
  });
}
