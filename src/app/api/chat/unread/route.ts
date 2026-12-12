import { unreadChannelIds } from "@/lib/chat/service";
import { chatViewer, NO_STORE, unauthorized } from "../_session";

export const dynamic = "force-dynamic";

/** GET /api/chat/unread: ids of the viewer's conversations with unread messages (the sidebar badge). */
export async function GET() {
  const viewer = await chatViewer();
  if (!viewer) return unauthorized();
  return Response.json({ ids: await unreadChannelIds(viewer.id) }, { headers: NO_STORE });
}
