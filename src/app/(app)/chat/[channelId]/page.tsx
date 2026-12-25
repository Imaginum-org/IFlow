import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChatShell } from "@/components/chat/ChatShell";
import { readableChannel } from "@/lib/chat/access";
import { channelMessages, conversationInfo } from "@/lib/chat/service";
import { chatBase } from "../data";
import { ToolClosed } from "@/components/shared/ToolClosed";
import { toolIsClosed } from "@/lib/authz/tools";

export const metadata: Metadata = { title: "Chat - IFlow" };

const ID = /^[a-z0-9]{10,40}$/i;

export default async function ChatChannelPage({
  params,
  searchParams,
}: {
  params: Promise<{ channelId: string }>;
  searchParams: Promise<{ thread?: string; m?: string }>;
}) {
  if (await toolIsClosed("chat")) return <ToolClosed tool="chat" />;
  const [{ channelId }, sp, base] = await Promise.all([params, searchParams, chatBase()]);
  if (!base) return null;
  // Private channels and DMs someone isn't in look exactly like missing ones.
  const access = await readableChannel(channelId, base.viewer);
  if (!access) notFound();
  const [info, page] = await Promise.all([conversationInfo(access, base.viewer), channelMessages(access.id, base.viewer)]);
  return (
    <ChatShell
      viewer={base.viewer}
      branding={base.branding}
      channels={base.channels}
      people={base.people}
      projects={base.projects}
      current={{ channel: info.channel, messages: page.messages, hasMore: page.hasMore, lastReadAt: info.lastReadAt, mentionable: info.mentionable }}
      threadId={sp.thread && ID.test(sp.thread) ? sp.thread : null}
      highlightId={sp.m && ID.test(sp.m) ? sp.m : null}
    />
  );
}
