import type { Metadata } from "next";
import { ChatShell } from "@/components/chat/ChatShell";
import { OpenLastConversation } from "@/components/chat/OpenLastConversation";
import { chatBase } from "./data";
import { ToolClosed } from "@/components/shared/ToolClosed";
import { toolIsClosed } from "@/lib/authz/tools";

export const metadata: Metadata = { title: "Chat - IFlow" };

/** The list of conversations (phones), or a jump to the last one (wider screens). */
export default async function ChatIndexPage() {
  if (await toolIsClosed("chat")) return <ToolClosed tool="chat" />;
  const base = await chatBase();
  if (!base) return null;
  return (
    <>
      <OpenLastConversation fallbackId={base.defaultId} known={base.channels.map((c) => c.id)} />
      <ChatShell
        viewer={base.viewer}
        branding={base.branding}
        channels={base.channels}
        people={base.people}
        projects={base.projects}
        current={null}
        threadId={null}
        highlightId={null}
      />
    </>
  );
}
