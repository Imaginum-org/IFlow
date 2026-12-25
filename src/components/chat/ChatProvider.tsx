"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ChatEvent } from "@/lib/chat/types";
import { isDesktopApp, notifyDesktop } from "@/lib/desktop/bridge";

/**
 * One per signed-in page (mounted in the app layout):
 *  - a read-only connection to the person's chat inbox on the realtime service, which
 *    receives "something changed" signals (ids only) the moment they happen;
 *  - the unread conversations for the sidebar badge;
 *  - a toast for new direct messages when chat isn't open on that conversation, and a Windows
 *    notification for them in IFlow for Windows when IFlow isn't in front.
 * Without the realtime service everything still works: the badge and open
 * conversations check the server every few seconds instead.
 */

type Listener = (e: ChatEvent) => void;
type ChatContextValue = {
  /** True while the live connection is up (open conversations then check less often). */
  connected: boolean;
  unread: ReadonlySet<string>;
  /** The conversation on screen (null when chat isn't open). */
  setActiveChannel: (id: string | null) => void;
  markSeen: (id: string) => void;
  markUnread: (id: string) => void;
  subscribe: (fn: Listener) => () => void;
  /** Tell this tab's own listeners that something changed (the server doesn't signal the person who did it). */
  emit: (e: ChatEvent) => void;
};

const ChatContext = createContext<ChatContextValue | null>(null);

export function useChat(): ChatContextValue {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("useChat must be used inside ChatProvider");
  return ctx;
}
/** Same as useChat, but null outside the provider (for components also used elsewhere). */
export const useOptionalChat = () => useContext(ChatContext);

const REALTIME_URL = process.env.NEXT_PUBLIC_REALTIME_URL;

/** `enabled` false (an admin turned Chat off for this person): no connection and no checks. */
export function ChatProvider({ userId, initialUnread, enabled, children }: { userId: string; initialUnread: string[]; enabled: boolean; children: React.ReactNode }) {
  const [unread, setUnread] = useState<Set<string>>(() => new Set(initialUnread));
  const [connected, setConnected] = useState(false);
  const listeners = useRef(new Set<Listener>());
  const activeRef = useRef<string | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;

  const subscribe = useCallback((fn: Listener) => {
    listeners.current.add(fn);
    return () => {
      listeners.current.delete(fn);
    };
  }, []);
  const markSeen = useCallback((id: string) => {
    setUnread((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);
  const markUnread = useCallback((id: string) => {
    setUnread((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
  }, []);
  const setActiveChannel = useCallback(
    (id: string | null) => {
      activeRef.current = id;
      if (id) markSeen(id);
    },
    [markSeen],
  );

  const dispatch = useCallback(
    (e: ChatEvent) => {
      for (const fn of listeners.current) fn(e);
      if (e.t !== "msg" || e.p) return; // thread replies don't make a conversation unread
      if (e.dm && e.n) notifyDesktop({ title: `New message from ${e.n}`, body: "Click to read it in IFlow.", path: `/chat/${e.c}` });
      const onScreen = activeRef.current === e.c && document.visibilityState === "visible";
      if (onScreen) return;
      setUnread((prev) => (prev.has(e.c) ? prev : new Set(prev).add(e.c)));
      if (e.dm && e.n) {
        toast(`New message from ${e.n}`, {
          id: `dm:${e.c}`,
          action: { label: "Open", onClick: () => router.push(`/chat/${e.c}`) },
        });
      }
    },
    [router],
  );

  // Live signals from the realtime service.
  useEffect(() => {
    if (!REALTIME_URL || !enabled) return;
    let provider: { destroy: () => void } | null = null;
    let cancelled = false;
    (async () => {
      try {
        const [{ HocuspocusProvider }, Y] = await Promise.all([import("@hocuspocus/provider"), import("yjs")]);
        if (cancelled) return;
        provider = new HocuspocusProvider({
          url: REALTIME_URL,
          name: `inbox:${userId}`,
          document: new Y.Doc(),
          token: async () => {
            const res = await fetch("/api/realtime/token?inbox=1", { cache: "no-store" });
            if (!res.ok) throw new Error(`realtime token: ${res.status}`);
            return ((await res.json()) as { token: string }).token;
          },
          onStatus: ({ status }: { status: string }) => setConnected(status === "connected"),
          onAuthenticationFailed: () => setConnected(false),
          onStateless: ({ payload }: { payload: string }) => {
            try {
              dispatch(JSON.parse(payload) as ChatEvent);
            } catch {
              /* not ours */
            }
          },
        });
      } catch {
        setConnected(false);
      }
    })();
    return () => {
      cancelled = true;
      provider?.destroy();
      setConnected(false);
    };
  }, [userId, dispatch, enabled]);

  // The badge also checks the server now and then (every 30 s without the live connection, 2 min with it).
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    const check = async () => {
      if (document.visibilityState !== "visible" && !isDesktopApp()) return; // the app's taskbar number stays right
      try {
        const res = await fetch("/api/chat/unread", { cache: "no-store" });
        if (!res.ok || stopped) return;
        const { ids } = (await res.json()) as { ids: string[] };
        const active = activeRef.current;
        setUnread(new Set(ids.filter((id) => id !== active || !pathRef.current?.startsWith("/chat"))));
      } catch {
        /* offline: try again later */
      }
    };
    const timer = setInterval(check, connected ? 120_000 : 30_000);
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [connected, enabled]);

  const emit = useCallback((e: ChatEvent) => {
    for (const fn of listeners.current) fn(e);
  }, []);

  const value = useMemo<ChatContextValue>(
    () => ({ connected, unread, setActiveChannel, markSeen, markUnread, subscribe, emit }),
    [connected, unread, setActiveChannel, markSeen, markUnread, subscribe, emit],
  );
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}
