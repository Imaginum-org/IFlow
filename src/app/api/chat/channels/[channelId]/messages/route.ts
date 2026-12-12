import { readableChannel } from "@/lib/chat/access";
import { channelMessages } from "@/lib/chat/service";
import { decodeCursor } from "@/lib/chat/rules";
import { log } from "@/lib/log";
import { chatViewer, notFound, NO_STORE, unauthorized } from "../../../_session";

export const dynamic = "force-dynamic";

/**
 * GET /api/chat/channels/<id>/messages
 *   ?before=<cursor>  an older page
 *   ?since=<ISO time> top-level messages created or changed since then (for open conversations)
 * Private channels and DMs answer 404 to non-members, the same as a missing channel.
 */
export async function GET(req: Request, { params }: { params: Promise<{ channelId: string }> }) {
  const viewer = await chatViewer();
  if (!viewer) return unauthorized();
  const { channelId } = await params;
  const channel = await readableChannel(channelId, viewer);
  if (!channel) return notFound();
  const sp = new URL(req.url).searchParams;
  const sinceRaw = sp.get("since");
  const since = sinceRaw ? new Date(sinceRaw) : null;
  if (since && Number.isNaN(since.getTime())) return Response.json({ error: "bad_request" }, { status: 400, headers: NO_STORE });
  try {
    const page = await channelMessages(channel.id, viewer, { before: decodeCursor(sp.get("before")), since });
    return Response.json({ ...page, member: channel.member, archived: !!channel.archivedAt }, { headers: NO_STORE });
  } catch (error) {
    log.error("chat.api.messages_failed", { error, channelId: channel.id });
    return Response.json({ error: "failed" }, { status: 500, headers: NO_STORE });
  }
}
