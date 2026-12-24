"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useChat } from "@/components/chat/ChatProvider";
import { listenForDesktopClicks, setDesktopUnread } from "@/lib/desktop/bridge";

/** IFlow for Windows only: opens clicked notifications and keeps the taskbar number right. */
export function DesktopBridge() {
  const router = useRouter();
  const { unread } = useChat();

  useEffect(() => listenForDesktopClicks((path) => router.push(path)), [router]);
  useEffect(() => setDesktopUnread("chat", unread.size), [unread]);
  // Signed out: no number left behind.
  useEffect(
    () => () => {
      setDesktopUnread("chat", 0);
      setDesktopUnread("notifications", 0);
    },
    [],
  );
  return null;
}
