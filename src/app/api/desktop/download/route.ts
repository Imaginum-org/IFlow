import { latestWindowsRelease } from "@/lib/desktop/release";

export const dynamic = "force-dynamic";

/** GET /api/desktop/download: always the newest Windows installer. A link that never changes. */
export async function GET() {
  const release = await latestWindowsRelease();
  return new Response(null, { status: 302, headers: { Location: release?.url ?? "/download", "Cache-Control": "no-store" } });
}
