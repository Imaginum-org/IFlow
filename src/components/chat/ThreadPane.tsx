"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { Spinner } from "@/components/ui";
import { useClock } from "@/components/shared/clock";
import { continuesGroup } from "@/lib/chat/rules";
import type { ChatMessage, ChatUser } from "@/lib/chat/types";
import { Composer } from "./Composer";
import { useLiveMessages } from "./live";
import { useOptionalChat } from "./ChatProvider";
import { MessageItem } from "./MessageItem";
import type { ConversationChannel } from "./Conversation";

const groupKey = (m: ChatMessage) => ({ authorId: m.author?.id ?? null, kind: m.kind, createdAt: m.createdAt });

/** A thread beside the conversation (full screen on phones). */
export function ThreadPane({
  rootId,
  channel,
  viewer,
  people,
  canModerate,
  canWrite,
  highlightId,
  onClose,
  onOpenPerson,
  onCreateIssue,
}: {
  rootId: string;
  channel: ConversationChannel;
  viewer: { id: string; username?: string };
  people: ChatUser[];
  canModerate: boolean;
  canWrite: boolean;
  highlightId: string | null;
  onClose: () => void;
  onOpenPerson: (userId: string) => void;
  onCreateIssue: (msg: ChatMessage) => void;
}) {
  const clock = useClock();
  const scrollRef = useRef<HTMLDivElement>(null);
  const { messages, loaded, upsert, markDeleted } = useLiveMessages({
    key: rootId,
    initial: null,
    url: (since) => `/api/chat/messages/${rootId}/thread${since ? `?since=${encodeURIComponent(since)}` : ""}`,
    pick: (j) => {
      const t = j as { root: ChatMessage; replies: ChatMessage[] };
      return [t.root, ...t.replies];
    },
    matches: (e) => e.t === "msg" && e.c === channel.id && (e.p === rootId || e.m === rootId),
    onGone: onClose,
  });
  // The conversation behind shows the reply count and the first message, so tell it too.
  const chat = useOptionalChat();
  const changed = useCallback(
    (m: ChatMessage) => {
      upsert(m);
      chat?.emit({ t: "msg", c: channel.id, m: m.id, p: rootId });
    },
    [upsert, chat, channel.id, rootId],
  );
  const deleted = useCallback(
    (id: string) => {
      markDeleted(id);
      chat?.emit({ t: "msg", c: channel.id, m: id, p: rootId });
    },
    [markDeleted, chat, channel.id, rootId],
  );
  const root = messages.find((m) => m.id === rootId);
  const [edit, setEdit] = useState<{ id: string; n: number } | null>(null);
  const editLast = () => {
    const last = [...messages].reverse().find((m) => m.author?.id === viewer.id && m.kind === "USER" && !m.deleted);
    if (last) setEdit((e) => ({ id: last.id, n: (e?.n ?? 0) + 1 }));
  };
  const replies = messages.filter((m) => m.id !== rootId && !m.deleted);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && !highlightId) el.scrollTop = el.scrollHeight;
  }, [replies.length, highlightId]);

  return (
    <aside
      className="fixed inset-0 z-overlay lg:static lg:z-auto lg:w-[380px] xl:w-[420px] shrink-0 flex flex-col bg-background lg:border-l border-surface-border"
      aria-label="Thread"
    >
      <header className="h-12 shrink-0 flex items-center justify-between gap-2 px-4 border-b border-surface-border">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-foreground">Thread</h2>
        </div>
        <p className="text-xs text-muted-foreground truncate mr-auto ml-1">{channel.kind === "DM" ? channel.label : `#${channel.label}`}</p>
        <button type="button" onClick={onClose} className="h-8 w-8 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-hover" aria-label="Close thread">
          <X size={16} />
        </button>
      </header>
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 pb-2">
        {!loaded || !root ? (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        ) : (
          <>
            {root.deleted ? (
              <p className="text-sm italic text-tertiary py-2">This message was deleted.</p>
            ) : (
              <MessageItem
                msg={root}
                continued={false}
                viewer={viewer}
                people={people}
                isDm={channel.kind === "DM"}
                onOpenPerson={onOpenPerson}
                editRequest={edit?.id === root.id ? edit.n : 0}
                canWrite={canWrite}
                canModerate={canModerate}
                inThread
                highlighted={highlightId === root.id}
                onCreateIssue={onCreateIssue}
                onChanged={changed}
                onDeleted={deleted}
              />
            )}
            <div className="relative flex items-center my-3" role="separator">
              <span className="text-2xs font-medium text-muted-foreground pr-2 shrink-0">
                {replies.length === 0 ? "No replies yet" : `${replies.length} ${replies.length === 1 ? "reply" : "replies"}`}
              </span>
              <span className="flex-1 h-px bg-surface-border" />
            </div>
            {replies.map((m, i) => (
              <MessageItem
                key={m.id}
                msg={m}
                continued={continuesGroup(replies[i - 1] && groupKey(replies[i - 1]!), groupKey(m), clock?.timeZone)}
                viewer={viewer}
                people={people}
                isDm={channel.kind === "DM"}
                onOpenPerson={onOpenPerson}
                editRequest={edit?.id === m.id ? edit.n : 0}
                canWrite={canWrite}
                canModerate={canModerate}
                inThread
                highlighted={highlightId === m.id}
                onCreateIssue={onCreateIssue}
                onChanged={changed}
                onDeleted={deleted}
              />
            ))}
          </>
        )}
      </div>
      {canWrite && (
        <div className="shrink-0 px-4 pb-3 pt-1">
          <Composer channelId={channel.id} parentId={rootId} placeholder="Reply in thread…" people={people} isDm={channel.kind === "DM"} autoFocus onEditLast={editLast} onSent={changed} />
        </div>
      )}
    </aside>
  );
}
