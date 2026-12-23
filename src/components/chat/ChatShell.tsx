"use client";

import { Sketch } from "@/components/sketch";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {  } from "lucide-react";
import { CREATE_ISSUE_EVENT, type CreateIssuePreset } from "@/components/board/CreateIssueDialog";
import type { Branding } from "@/lib/branding";
import { titleFromMessage } from "@/lib/chat/rules";
import type { ChatChannelSummary, ChatMessage, ChatUser } from "@/lib/chat/types";
import { linkIssueToMessage, openDirectMessage } from "@/server/actions/chat.actions";
import { useOptionalChat } from "./ChatProvider";
import { ChannelSidebar } from "./ChannelSidebar";
import { Conversation, type ConversationChannel } from "./Conversation";
import { ThreadPane } from "./ThreadPane";
import { BrowseChannelsDialog, ChannelDetailsDialog, NewChannelDialog, NewMessageDialog } from "./dialogs";
import { cn } from "@/lib/utils";

export type ChatShellProps = {
  viewer: { id: string; username?: string; role: string };
  branding: Branding;
  channels: ChatChannelSummary[];
  people: ChatUser[];
  projects: { id: string; name: string }[];
  current: { channel: ConversationChannel; messages: ChatMessage[]; hasMore: boolean; lastReadAt: string | null; mentionable: ChatUser[] } | null;
  threadId: string | null;
  highlightId: string | null;
};

export function ChatShell({ viewer, branding, channels: initialChannels, people, projects, current, threadId: initialThread, highlightId }: ChatShellProps) {
  const router = useRouter();
  const chat = useOptionalChat();
  const [channels, setChannels] = useState(initialChannels);
  const [threadId, setThreadId] = useState(initialThread);
  const [dialog, setDialog] = useState<null | "channel" | "dm" | "browse" | "details">(null);
  const channelId = current?.channel.id ?? null;

  useEffect(() => setChannels(initialChannels), [initialChannels]);
  useEffect(() => setThreadId(initialThread), [initialThread, channelId]);

  const reloadChannels = useCallback(async () => {
    try {
      const res = await fetch("/api/chat/channels", { cache: "no-store" });
      if (res.ok) setChannels(((await res.json()) as { channels: ChatChannelSummary[] }).channels);
    } catch {
      /* next time */
    }
  }, []);

  // New channels, renames, people added or removed, and new DMs appear without a reload.
  useEffect(() => {
    if (!chat) return;
    return chat.subscribe((e) => {
      if (e.t === "chan") void reloadChannels();
      if (e.t === "msg" && !e.p && !channels.some((c) => c.id === e.c)) void reloadChannels();
    });
  }, [chat, channels, reloadChannels]);
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === "visible" && reloadChannels(), 60_000);
    return () => clearInterval(t);
  }, [reloadChannels]);

  // The open thread lives in the address (?thread=…), so links and reloads keep it.
  const openThread = useCallback(
    (msg: ChatMessage) => {
      const root = msg.parentId ?? msg.id;
      setThreadId(root);
      if (channelId) window.history.replaceState(null, "", `/chat/${channelId}?thread=${root}`);
    },
    [channelId],
  );
  const closeThread = useCallback(() => {
    setThreadId(null);
    if (channelId) window.history.replaceState(null, "", `/chat/${channelId}`);
  }, [channelId]);

  const createIssue = useCallback(
    (msg: ChatMessage) => {
      if (!current) return;
      const where = current.channel.kind === "DM" ? `a direct message with ${current.channel.label}` : `#${current.channel.label}`;
      const link = `${window.location.origin}/chat/${msg.channelId}?${msg.parentId ? `thread=${msg.parentId}&` : ""}m=${msg.id}`;
      const detail: CreateIssuePreset = {
        title: titleFromMessage(msg.body),
        description: `${msg.body}\n\nFrom ${msg.author?.displayName ?? "a message"} in ${where}: ${link}`,
        onCreated: async (issue) => {
          const res = await linkIssueToMessage({ messageId: msg.id, ticketId: issue.id });
          if (!res.success) toast.error(res.error);
          else chat?.emit({ t: "msg", c: msg.channelId, m: res.data.id, p: msg.parentId ?? msg.id });
        },
      };
      window.dispatchEvent(new CustomEvent(CREATE_ISSUE_EVENT, { detail }));
    },
    [current, chat],
  );

  const openPerson = useCallback(
    async (userId: string) => {
      const res = await openDirectMessage({ userIds: [userId] });
      if (!res.success) return void toast.error(res.error);
      void reloadChannels();
      router.push(`/chat/${res.data.id}`);
    },
    [reloadChannels, router],
  );

  const canModerate = viewer.role === "ADMIN" || !!current?.channel.canManage;

  return (
    <div className="flex-1 min-h-0 flex">
      <ChannelSidebar
        channels={channels}
        activeId={channelId}
        branding={branding}
        onNewChannel={() => setDialog("channel")}
        onBrowse={() => setDialog("browse")}
        onNewMessage={() => setDialog("dm")}
        className={cn("w-full lg:w-64 xl:w-72 shrink-0", current ? "hidden lg:flex" : "flex")}
      />

      {current ? (
        <>
          <Conversation
            key={current.channel.id}
            channel={current.channel}
            initial={current.messages}
            initialHasMore={current.hasMore}
            lastReadAt={current.lastReadAt}
            viewer={viewer}
            people={current.mentionable}
            canModerate={canModerate}
            highlightId={threadId ? null : highlightId}
            onOpenThread={openThread}
            onOpenPerson={openPerson}
            onOpenDetails={() => setDialog("details")}
            onCreateIssue={createIssue}
            onJoined={() => {
              void reloadChannels();
              router.refresh();
            }}
            onGone={() => {
              toast.error("That conversation isn't available any more");
              router.push("/chat");
            }}
          />
          {threadId && (
            <ThreadPane
              key={threadId}
              rootId={threadId}
              channel={current.channel}
              viewer={viewer}
              people={current.mentionable}
              canModerate={canModerate}
              canWrite={current.channel.member && !current.channel.archived}
              highlightId={highlightId}
              onClose={closeThread}
              onOpenPerson={openPerson}
              onCreateIssue={createIssue}
            />
          )}
        </>
      ) : (
        <div className="hidden lg:flex flex-1 items-center justify-center text-center p-10">
          <div>
            <Sketch name="chat" draw className="mx-auto w-52 text-foreground" />
            <p className="note text-[20px] text-foreground mt-2">What’s on your mind?</p>
            <p className="text-sm text-muted-foreground mt-1">Pick a conversation, or start a new one.</p>
          </div>
        </div>
      )}

      {dialog === "channel" && (
        <NewChannelDialog
          people={people}
          viewerId={viewer.id}
          onClose={() => setDialog(null)}
          onCreated={(id) => {
            setDialog(null);
            void reloadChannels();
            router.push(`/chat/${id}`);
          }}
        />
      )}
      {dialog === "dm" && <NewMessageDialog people={people} viewerId={viewer.id} onClose={() => setDialog(null)} />}
      {dialog === "browse" && <BrowseChannelsDialog onClose={() => setDialog(null)} onChanged={reloadChannels} />}
      {dialog === "details" && current && (
        <ChannelDetailsDialog
          channelId={current.channel.id}
          people={people}
          projects={projects}
          viewerId={viewer.id}
          onClose={() => setDialog(null)}
          onChanged={() => {
            void reloadChannels();
            router.refresh();
          }}
          onLeft={() => {
            setDialog(null);
            void reloadChannels();
            router.push("/chat");
          }}
        />
      )}
    </div>
  );
}
