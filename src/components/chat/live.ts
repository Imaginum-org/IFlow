"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatEvent, ChatMessage } from "@/lib/chat/types";
import { useOptionalChat } from "./ChatProvider";

/** Messages by id, newest version wins, in time order. */
export function mergeMessages(list: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  if (incoming.length === 0) return list;
  const map = new Map(list.map((m) => [m.id, m]));
  for (const m of incoming) {
    const old = map.get(m.id);
    if (!old || old.updatedAt <= m.updatedAt) map.set(m.id, m);
  }
  return [...map.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

const newest = (list: ChatMessage[]) => list.reduce<string | null>((max, m) => (!max || m.updatedAt > max ? m.updatedAt : max), null);

/**
 * A list of messages that stays current: it asks the server for what changed whenever a
 * live signal matches (`matches`), and every few seconds otherwise (4 s without the
 * realtime service, 25 s with it; never while the tab is hidden).
 *
 * `url(since)` builds the request; `pick` takes the messages out of the answer. With
 * `initial` null the first request loads everything.
 */
export function useLiveMessages(opts: {
  key: string;
  initial: ChatMessage[] | null;
  url: (since: string | null) => string;
  pick: (json: unknown) => ChatMessage[];
  matches: (e: ChatEvent) => boolean;
  onGone?: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(opts.initial ?? []);
  const [loaded, setLoaded] = useState(opts.initial !== null);
  const sinceRef = useRef<string | null>(opts.initial ? newest(opts.initial) : null);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const inflight = useRef(false);
  const again = useRef(false);
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshRef = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => () => {
    if (retry.current) clearTimeout(retry.current);
  }, []);
  const chat = useOptionalChat();

  const refresh = useCallback(async () => {
    if (inflight.current) {
      again.current = true;
      return;
    }
    inflight.current = true;
    try {
      do {
        again.current = false;
        const res = await fetch(optsRef.current.url(sinceRef.current), { cache: "no-store" });
        if (res.status === 404) {
          optsRef.current.onGone?.();
          return;
        }
        if (!res.ok) {
          // The first load failed (a hiccup, a deploy): try again soon rather than at the next slow check.
          if (!loadedRef.current) retry.current = setTimeout(() => void refreshRef.current?.(), 2000);
          return;
        }
        const incoming = optsRef.current.pick(await res.json());
        const max = newest(incoming);
        if (max && (!sinceRef.current || max > sinceRef.current)) sinceRef.current = max;
        setMessages((prev) => mergeMessages(prev, incoming));
        setLoaded(true);
      } while (again.current);
    } catch {
      /* offline: try again soon if nothing has loaded yet, otherwise at the next check */
      if (!loadedRef.current) retry.current = setTimeout(() => void refreshRef.current?.(), 2000);
    } finally {
      inflight.current = false;
    }
  }, []);
  refreshRef.current = refresh;

  // A new conversation: start over.
  useEffect(() => {
    setMessages(opts.initial ?? []);
    setLoaded(opts.initial !== null);
    sinceRef.current = opts.initial ? newest(opts.initial) : null;
    if (opts.initial === null) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.key]);

  // Live signals.
  useEffect(() => {
    if (!chat) return;
    return chat.subscribe((e) => {
      if (optsRef.current.matches(e)) refresh();
    });
  }, [chat, refresh]);

  // Regular checks, and one when the tab comes back.
  const connected = chat?.connected ?? false;
  useEffect(() => {
    const tick = () => document.visibilityState === "visible" && refresh();
    const timer = setInterval(tick, connected ? 25_000 : 4_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [connected, refresh]);

  /** Put a message the viewer just sent or changed into the list right away. */
  const upsert = useCallback((m: ChatMessage) => {
    setMessages((prev) => mergeMessages(prev, [m]));
    if (!sinceRef.current || m.updatedAt > sinceRef.current) sinceRef.current = m.updatedAt;
  }, []);
  const markDeleted = useCallback((id: string) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, deleted: true, body: "", reactions: [], issues: [], issue: null } : m)));
  }, []);

  return { messages, setMessages, loaded, refresh, upsert, markDeleted };
}

/** "Asha is typing…" from live signals, for one conversation. Each name fades after 5 s. */
export function useTyping(channelId: string, viewerId: string): string[] {
  const chat = useOptionalChat();
  const [typing, setTyping] = useState<Record<string, { name: string; until: number }>>({});
  useEffect(() => {
    setTyping({});
    if (!chat) return;
    const off = chat.subscribe((e) => {
      if (e.t === "typing" && e.c === channelId && e.u !== viewerId) {
        setTyping((t) => ({ ...t, [e.u]: { name: e.n, until: Date.now() + 5000 } }));
      }
      // Their message arrived: they stopped typing.
      if (e.t === "msg" && e.c === channelId) setTyping({});
    });
    const timer = setInterval(() => {
      setTyping((t) => {
        const now = Date.now();
        const left = Object.fromEntries(Object.entries(t).filter(([, v]) => v.until > now));
        return Object.keys(left).length === Object.keys(t).length ? t : left;
      });
    }, 1000);
    return () => {
      off();
      clearInterval(timer);
    };
  }, [chat, channelId, viewerId]);
  return Object.values(typing).map((v) => v.name);
}
