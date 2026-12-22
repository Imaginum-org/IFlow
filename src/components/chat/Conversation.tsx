"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { Archive, ArrowDown, ChevronLeft, Hash, Info, Lock, Users } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/shared/Avatar";
import { useClock } from "@/components/shared/clock";
import { Button, Spinner } from "@/components/ui";
import { continuesGroup, dayKeyOf, dayLabel, encodeCursor } from "@/lib/chat/rules";
import type { ChatChannelDetail, ChatMessage, ChatUser } from "@/lib/chat/types";
import { joinChannel, markChannelRead, markUnreadFrom } from "@/server/actions/chat.actions";
import { useOptionalChat } from "./ChatProvider";
import { Composer } from "./Composer";
import { useLiveMessages, useTyping } from "./live";
import { MessageItem } from "./MessageItem";
import { LAST_CHANNEL_KEY } from "./OpenLastConversation";
import { cn } from "@/lib/utils";

export type ConversationChannel = Pick<
  ChatChannelDetail,
  "id" | "kind" | "name" | "label" | "topic" | "isDefault" | "archived" | "member" | "memberCount" | "dmUsers" | "canManage"
>;

const groupKey = (m: ChatMessage) => ({ authorId: m.author?.id ?? null, kind: m.kind, createdAt: m.createdAt });

export function ChannelTitle({ channel, className }: { channel: Pick<ConversationChannel, "kind" | "label" | "dmUsers">; className?: string }) {
  if (channel.kind === "DM") {
    return (
      <span className={cn("flex items-center gap-2 min-w-0", className)}>
        <span className="flex -space-x-1.5 shrink-0">
          {channel.dmUsers.slice(0, 3).map((u) => (
            <span key={u.id} className="ring-2 ring-background rounded-full">
              <Avatar displayName={u.displayName} avatarColor={u.avatarColor} size="xs" />
            </span>
          ))}
        </span>
        <span className="truncate">{channel.label}</span>
      </span>
    );
  }
  const Icon = channel.kind === "PRIVATE" ? Lock : Hash;
  return (
    <span className={cn("flex items-center gap-1.5 min-w-0", className)}>
      <Icon size={15} className="text-muted-foreground shrink-0" strokeWidth={2.25} />
      <span className="truncate">{channel.label}</span>
    </span>
  );
}

export function Conversation({
  channel,
  initial,
  initialHasMore,
  lastReadAt,
  viewer,
  people,
  canModerate,
  highlightId,
  onOpenThread,
  onOpenPerson,
  onOpenDetails,
  onCreateIssue,
  onJoined,
  onGone,
}: {
  channel: ConversationChannel;
  initial: ChatMessage[];
  initialHasMore: boolean;
  /** When the viewer last read this conversation, before opening it now. */
  lastReadAt: string | null;
  viewer: { id: string; username?: string };
  people: ChatUser[];
  canModerate: boolean;
  highlightId: string | null;
  onOpenThread: (msg: ChatMessage) => void;
  onOpenPerson: (userId: string) => void;
  onOpenDetails: () => void;
  onCreateIssue: (msg: ChatMessage) => void;
  onJoined: () => void;
  onGone: () => void;
}) {
  const clock = useClock();
  const tz = clock?.timeZone;
  const chat = useOptionalChat();
  const [member, setMember] = useState(channel.member);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [joining, setJoining] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const prevHeight = useRef<number | null>(null);
  const lastCount = useRef(initial.length);
  // Messages from others after this time sit under a "New" line, until the viewer writes something.
  const [newSince, setNewSince] = useState(lastReadAt);
  // "Mark unread" holds until the conversation is opened again or the viewer writes in it.
  const keepUnread = useRef(false);
  const [away, setAway] = useState(false);
  const [missed, setMissed] = useState(false);
  const [edit, setEdit] = useState<{ id: string; n: number } | null>(null);
  const typing = useTyping(channel.id, viewer.id);

  const { messages, setMessages, upsert, markDeleted } = useLiveMessages({
    key: channel.id,
    initial,
    url: (since) => `/api/chat/channels/${channel.id}/messages${since ? `?since=${encodeURIComponent(since)}` : ""}`,
    pick: (j) => (j as { messages: ChatMessage[] }).messages,
    matches: (e) => e.t === "msg" && e.c === channel.id,
    onGone,
  });

  useEffect(() => setMember(channel.member), [channel.id, channel.member]);

  // This conversation is on screen: it's read, and the badge drops it.
  useEffect(() => {
    if (keepUnread.current) return;
    chat?.setActiveChannel(channel.id);
    try {
      window.localStorage.setItem(LAST_CHANNEL_KEY, channel.id);
    } catch {}
    return () => chat?.setActiveChannel(null);
  }, [chat, channel.id]);
  const lastMessageId = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (!member) return;
    const mark = () => {
      if (document.visibilityState !== "visible" || keepUnread.current) return;
      chat?.markSeen(channel.id);
      void markChannelRead({ channelId: channel.id });
    };
    const t = setTimeout(mark, 600);
    document.addEventListener("visibilitychange", mark);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", mark);
    };
  }, [chat, channel.id, member, lastMessageId]);

  // Scrolling: start at the bottom (or the linked message), follow new messages while at the
  // bottom, and keep the view steady when older messages are added above.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (prevHeight.current !== null) {
      el.scrollTop += el.scrollHeight - prevHeight.current;
      prevHeight.current = null;
    } else if (atBottom.current && !(highlightId && lastCount.current === initial.length && messages === initial)) {
      el.scrollTop = el.scrollHeight;
    } else if (messages.length > lastCount.current && !atBottom.current) {
      setMissed(true);
    }
    lastCount.current = messages.length;
  }, [messages, highlightId, initial]);
  useEffect(() => {
    atBottom.current = true;
    const el = scrollRef.current;
    if (el && !highlightId) el.scrollTop = el.scrollHeight;
  }, [channel.id, highlightId]);

  const loadOlder = useCallback(async () => {
    const first = messages[0];
    if (!first || loadingOlder || !hasMore) return;
    setLoadingOlder(true);
    try {
      const res = await fetch(`/api/chat/channels/${channel.id}/messages?before=${encodeURIComponent(encodeCursor(first.createdAt, first.id))}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const j = (await res.json()) as { messages: ChatMessage[]; hasMore: boolean };
      prevHeight.current = scrollRef.current?.scrollHeight ?? null;
      setMessages((prev) => [...j.messages.filter((m) => !prev.some((p) => p.id === m.id)), ...prev]);
      setHasMore(j.hasMore);
    } catch {
      toast.error("Couldn't load older messages");
    } finally {
      setLoadingOlder(false);
    }
  }, [messages, loadingOlder, hasMore, channel.id, setMessages]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const below = el.scrollHeight - el.scrollTop - el.clientHeight;
    atBottom.current = below < 80;
    setAway(below > 240);
    if (atBottom.current) setMissed(false);
    if (el.scrollTop < 120 && hasMore && !loadingOlder) void loadOlder();
  };

  const join = async () => {
    setJoining(true);
    const res = await joinChannel({ channelId: channel.id });
    setJoining(false);
    if (!res.success) return toast.error(res.error);
    setMember(true);
    onJoined();
  };

  const toLatest = () => {
    const el = scrollRef.current;
    if (!el) return;
    atBottom.current = true;
    el.scrollTop = el.scrollHeight;
  };

  const markUnread = useCallback(
    async (m: ChatMessage) => {
      keepUnread.current = true;
      const res = await markUnreadFrom({ messageId: m.id });
      if (!res.success) {
        keepUnread.current = false;
        return toast.error(res.error);
      }
      setNewSince(res.data.lastReadAt);
      chat?.setActiveChannel(null);
      chat?.markUnread(channel.id);
      toast.success("Marked unread");
    },
    [chat, channel.id],
  );

  // An open thread on this message hears about changes made here.
  const changed = useCallback(
    (m: ChatMessage) => {
      upsert(m);
      chat?.emit({ t: "msg", c: channel.id, m: m.id });
    },
    [upsert, chat, channel.id],
  );
  const deleted = useCallback(
    (id: string) => {
      markDeleted(id);
      chat?.emit({ t: "msg", c: channel.id, m: id });
    },
    [markDeleted, chat, channel.id],
  );

  const visible = messages.filter((m) => !m.deleted || m.replyCount > 0);
  const isNew = (m: ChatMessage) => !!newSince && m.createdAt > newSince && (m.author?.id !== viewer.id || keepUnread.current);
  const firstNew = visible.find(isNew)?.id;
  const editLast = () => {
    const last = [...messages].reverse().find((m) => m.author?.id === viewer.id && m.kind === "USER" && !m.deleted);
    if (last) setEdit((e) => ({ id: last.id, n: (e?.n ?? 0) + 1 }));
  };
  const canWrite = member && !channel.archived;
  const placeholder = channel.kind === "DM" ? `Message ${channel.label}` : `Message #${channel.label}`;

  return (
    <section className="flex-1 min-w-0 flex flex-col bg-background" aria-label={channel.kind === "DM" ? `Conversation with ${channel.label}` : `#${channel.label}`}>
      {/* Header */}
      <header className="h-12 shrink-0 flex items-center gap-2 px-3 sm:px-4 border-b border-surface-border">
        <Link href="/chat" className="lg:hidden -ml-1 h-8 w-8 flex items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover" aria-label="All conversations">
          <ChevronLeft size={18} />
        </Link>
        <h2 className="text-[15px] font-semibold text-foreground min-w-0 shrink">
          <ChannelTitle channel={channel} />
        </h2>
        {channel.topic && (
          <p className="hidden md:block text-sm text-muted-foreground truncate min-w-0 flex-1 border-l border-surface-border pl-3 ml-1" title={channel.topic}>
            {channel.topic}
          </p>
        )}
        <div className="ml-auto flex items-center gap-1 shrink-0">
          {channel.kind !== "DM" && (
            <button
              type="button"
              onClick={onOpenDetails}
              className="h-8 px-2 inline-flex items-center gap-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground hover:bg-surface-hover"
              aria-label={`${channel.memberCount} members`}
              title="Members"
            >
              <Users size={15} />
              <span className="tabular-nums">{channel.memberCount}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenDetails}
            className="h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-surface-hover"
            aria-label="Conversation details"
            title="Details"
          >
            <Info size={16} />
          </button>
        </div>
      </header>

      {/* Messages */}
      <div className="relative flex-1 min-h-0 flex flex-col">
      <div
        ref={scrollRef}
        onScroll={onScroll}
        // A picture that finishes loading pushes the newest message down: stay with it.
        onLoadCapture={() => {
          const el = scrollRef.current;
          if (el && atBottom.current) el.scrollTop = el.scrollHeight;
        }}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 sm:px-5 pt-3 pb-2" role="log" aria-live="polite" aria-relevant="additions">
        {hasMore ? (
          <div className="flex justify-center py-2">
            <Button size="sm" variant="ghost" onClick={loadOlder} disabled={loadingOlder}>
              {loadingOlder ? <Spinner size={14} /> : null} Load older messages
            </Button>
          </div>
        ) : (
          <ConversationStart channel={channel} />
        )}

        {visible.map((m, i) => {
          const prev = visible[i - 1];
          const newDay = !prev || dayKeyOf(prev.createdAt, tz) !== dayKeyOf(m.createdAt, tz);
          return (
            <Fragment key={m.id}>
              {newDay && (
                <div className="relative flex items-center justify-center my-3" role="separator" aria-label={dayLabel(m.createdAt, clock?.now ?? Date.now(), tz)}>
                  <span className="absolute inset-x-0 top-1/2 h-px bg-surface-border" />
                  <span className="relative px-2.5 py-0.5 rounded-full border border-surface-border bg-background text-2xs font-medium text-muted-foreground">
                    {dayLabel(m.createdAt, clock?.now ?? Date.now(), tz)}
                  </span>
                </div>
              )}
              {m.id === firstNew && (
                <div className="relative flex items-center my-2" role="separator" aria-label="New messages">
                  <span className="flex-1 h-px bg-danger/50" />
                  <span className="pl-2 text-2xs font-semibold text-danger">New</span>
                </div>
              )}
              <MessageItem
                msg={m}
                people={people}
                isDm={channel.kind === "DM"}
                editRequest={edit?.id === m.id ? edit.n : 0}
                onMarkUnread={member ? markUnread : undefined}
                onOpenPerson={onOpenPerson}
                continued={!newDay && !m.deleted && m.id !== firstNew && continuesGroup(prev && groupKey(prev), groupKey(m), tz)}
                viewer={viewer}
                canWrite={canWrite}
                canModerate={canModerate}
                highlighted={highlightId === m.id}
                onReply={onOpenThread}
                onCreateIssue={onCreateIssue}
                onChanged={changed}
                onDeleted={deleted}
              />
            </Fragment>
          );
        })}
      </div>
      {(away || missed) && (
        <button
          type="button"
          onClick={toLatest}
          className={cn(
            "absolute bottom-2 left-1/2 -translate-x-1/2 z-10 h-8 px-3 inline-flex items-center gap-1.5 rounded-full border text-xs font-medium shadow-pop transition-colors focus-visible:outline-none focus-visible:shadow-focus",
            missed ? "bg-primary border-primary text-primary-foreground hover:bg-primary/90" : "bg-surface-elevated border-surface-border text-foreground hover:bg-surface-hover",
          )}
        >
          <ArrowDown size={13} /> {missed ? "New messages" : "Jump to latest"}
        </button>
      )}
      </div>

      {/* Typing, and the box (or why there isn't one) */}
      <div className="shrink-0 px-3 sm:px-5 pb-3">
        <p className="h-5 text-2xs text-muted-foreground truncate" aria-live="polite">
          {typing.length === 1 ? `${typing[0]} is typing…` : typing.length > 1 ? `${typing.slice(0, 2).join(" and ")}${typing.length > 2 ? " and others" : ""} are typing…` : ""}
        </p>
        {channel.archived ? (
          <div className="flex items-center gap-2 rounded-xl border border-surface-border bg-surface-base px-4 py-3 text-sm text-muted-foreground">
            <Archive size={15} /> This channel is archived. You can read it, but nobody can post.
          </div>
        ) : !member ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-surface-border bg-surface-base px-4 py-3">
            <p className="text-sm text-muted-foreground">
              You&apos;re reading <span className="font-medium text-foreground">#{channel.label}</span>. Join to post and get its updates.
            </p>
            <Button variant="primary" size="sm" onClick={join} disabled={joining}>
              {joining ? "Joining…" : "Join channel"}
            </Button>
          </div>
        ) : (
          <Composer
            channelId={channel.id}
            placeholder={placeholder}
            people={people}
            isDm={channel.kind === "DM"}
            autoFocus
            onEditLast={editLast}
            onSent={(m) => {
              atBottom.current = true;
              setNewSince(null);
              if (keepUnread.current) {
                keepUnread.current = false;
                chat?.setActiveChannel(channel.id);
              }
              upsert(m);
            }}
          />
        )}
      </div>
    </section>
  );
}

function ConversationStart({ channel }: { channel: ConversationChannel }) {
  return (
    <div className="pt-6 pb-4 max-w-xl">
      <div className="h-11 w-11 rounded-xl bg-primary/10 text-primary flex items-center justify-center mb-3">
        {channel.kind === "DM" ? <Users size={20} /> : channel.kind === "PRIVATE" ? <Lock size={20} /> : <Hash size={20} />}
      </div>
      <h3 className="text-lg font-semibold text-foreground">
        {channel.kind === "DM" ? channel.label : `Welcome to #${channel.label}`}
      </h3>
      <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
        {channel.kind === "DM"
          ? channel.dmUsers.length === 0
            ? "Notes to yourself. Only you can see this."
            : `This is the start of your conversation with ${channel.label}. Only the people here can read it.`
          : channel.isDefault
            ? "Everyone in the company is here. Use it for announcements and anything the whole team should see."
            : channel.kind === "PRIVATE"
              ? "This channel is private: only the people added to it can find it or read it."
              : "Anyone in the company can find and join this channel."}{" "}
        Mention an issue key like <span className="font-mono">DEV-42</span> to show it here.
      </p>
    </div>
  );
}
