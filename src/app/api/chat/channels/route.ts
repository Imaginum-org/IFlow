import { channelList, ensureDefaultChannel } from "@/lib/chat/service";
import { log } from "@/lib/log";
import { chatViewer, NO_STORE, unauthorized } from "../_session";

export const dynamic = "force-dynamic";

/** GET /api/chat/channels: the viewer's channels and direct messages, with unread flags. */
export async function GET() {
  const viewer = await chatViewer();
  if (!viewer) return unauthorized();
  try {
    await ensureDefaultChannel(viewer);
    return Response.json({ channels: await channelList(viewer) }, { headers: NO_STORE });
  } catch (error) {
    log.error("chat.api.channels_failed", { error });
    return Response.json({ error: "failed" }, { status: 500, headers: NO_STORE });
  }
}
