import { latestWindowsRelease } from "@/lib/desktop/release";

export const dynamic = "force-dynamic";

/**
 * GET /api/desktop/update: installed copies of IFlow for Windows ask here for the newest version
 * (desktop/src-tauri/tauri.release.conf.json). They compare versions and check the signature
 * themselves. 204 means there is nothing to offer.
 */
export async function GET() {
  const release = await latestWindowsRelease();
  if (!release) return new Response(null, { status: 204 });
  return Response.json(
    {
      version: release.version,
      notes: "",
      ...(release.date ? { pub_date: release.date } : {}),
      platforms: { "windows-x86_64": { url: release.url, signature: release.signature } },
    },
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
}
