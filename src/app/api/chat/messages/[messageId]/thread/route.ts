import { prisma } from "@/lib/prisma";
import { readableChannel } from "@/lib/chat/access";
import { messageSelect, threadMessages } from "@/lib/chat/service";
import { log } from "@/lib/log";
import { chatViewer, notFound, NO_STORE, unauthorized } from "../../../_session";

export const dynamic = "force-dynamic";

/** GET /api/chat/messages/<id>/thread[?since=<ISO time>]: a thread's first message and its replies. */
export async function GET(req: Request, { params }: { params: Promise<{ messageId: string }> }) {
  const viewer = await chatViewer();
  if (!viewer) return unauthorized();
  const { messageId } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(messageId)) return notFound();
  const root = await prisma.message.findFirst({ where: { id: messageId, parentId: null }, select: messageSelect });
  if (!root || !(await readableChannel(root.channelId, viewer))) return notFound();
  const sinceRaw = new URL(req.url).searchParams.get("since");
  const since = sinceRaw ? new Date(sinceRaw) : null;
  if (since && Number.isNaN(since.getTime())) return Response.json({ error: "bad_request" }, { status: 400, headers: NO_STORE });
  try {
    return Response.json(await threadMessages(root, viewer, since), { headers: NO_STORE });
  } catch (error) {
    log.error("chat.api.thread_failed", { error, messageId });
    return Response.json({ error: "failed" }, { status: 500, headers: NO_STORE });
  }
}
