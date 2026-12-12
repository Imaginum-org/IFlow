"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export const LAST_CHANNEL_KEY = "iflow:chat-last";

/** On wide screens /chat opens the last conversation (or #general); phones keep the list. */
export function OpenLastConversation({ fallbackId, known }: { fallbackId: string; known: string[] }) {
  const router = useRouter();
  useEffect(() => {
    if (!window.matchMedia("(min-width: 1024px)").matches) return;
    let last: string | null = null;
    try {
      last = window.localStorage.getItem(LAST_CHANNEL_KEY);
    } catch {}
    router.replace(`/chat/${last && known.includes(last) ? last : fallbackId}`);
  }, [router, fallbackId, known]);
  return null;
}
