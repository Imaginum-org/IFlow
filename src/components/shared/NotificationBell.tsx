"use client";

import { useState, useRef } from "react";
import { Popover } from "@/components/ui";
import { useVisibleInterval } from "./use-visible-interval";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, AtSign, Loader2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useUIStore } from "@/stores/ui.store";
import { toast } from "sonner";
import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  type NotificationItem,
} from "@/server/actions/notification.actions";
import { avatarTextColor } from "./avatar-text";

// Events that need the person's attention pop up like @mentions: a board issue
// handed to them (TICKET_ASSIGNED, src/lib/notify.ts) and Page Tracker events.
const POPUP_TYPES = new Set([
  "CHAT_MENTION",
  "TICKET_ASSIGNED",
  "WORK_ASSIGNED",
  "WORK_REASSIGNED",
  "REVIEW_REQUESTED",
  "REVIEW_APPROVED",
  "REVIEW_CHANGES",
  "WORK_BLOCKED",
  "BUG_ASSIGNED",
  "BUG_RETEST",
  "BUG_RETEST_RESULT",
  "MEETING",
]);

function timeAgoSafe(date: string | Date): string {
  try {
    const d = new Date(date);
    if (Number.isNaN(d.getTime())) return "";
    return formatDistanceToNow(d, { addSuffix: true });
  } catch {
    return "";
  }
}

export function NotificationBell() {
  const router = useRouter();
  const { setOpenTicketId } = useUIStore();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [navigatingId, setNavigatingId] = useState<string | null>(null);
  // IDs already popped up this browser session — polls must not re-fire them
  const poppedIds = useRef<Set<string> | null>(null);

  const getPoppedIds = () => {
    if (!poppedIds.current) {
      try {
        poppedIds.current = new Set(
          JSON.parse(sessionStorage.getItem("iflow-popped-notifs") || "[]")
        );
      } catch {
        poppedIds.current = new Set();
      }
    }
    return poppedIds.current;
  };

  const rememberPopped = (ids: string[]) => {
    const set = getPoppedIds();
    ids.forEach((id) => set.add(id));
    try {
      sessionStorage.setItem("iflow-popped-notifs", JSON.stringify([...set].slice(-50)));
    } catch {
      // storage unavailable — in-memory set still dedupes this session
    }
  };

  const fetchData = async () => {
    setLoading(true);
    const result = await getNotifications({ limit: 30 });
    if (result.success) {
      setItems(result.data.items);
      setUnreadCount(result.data.unreadCount);
      popupUnreadMentions(result.data.items);
    }
    setLoading(false);
  };

  // Attention-grabbing popup for unread @mentions: fires on app open and
  // whenever new mentions arrive while the app is open (max 3 per batch,
  // each notification pops only once per browser session).
  const popupUnreadMentions = (all: NotificationItem[]) => {
    const seen = getPoppedIds();
    const fresh = all
      .filter((n) => !n.isRead && (n.type === "MENTION" || POPUP_TYPES.has(n.type)) && !seen.has(n.id))
      .slice(0, 3);
    if (fresh.length === 0) return;
    rememberPopped(fresh.map((n) => n.id));
    fresh.forEach((item) => {
      toast.message(item.title, {
        description: item.body ?? undefined,
        duration: 10000,
        action:
          item.ticketId || item.link
            ? { label: "View", onClick: () => handleItemClick(item) }
            : undefined,
      });
    });
  };

  // Poll only while the tab is visible, and catch up as soon as it becomes visible again.
  useVisibleInterval(fetchData, 30_000);

  const handleOpen = (next: boolean) => {
    setOpen(next);
    if (next) fetchData();
  };

  const handleItemClick = async (item: NotificationItem) => {
    if (!item.isRead) {
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
      const res = await markNotificationRead({ notificationId: item.id });
      if (!res.success) fetchData(); // roll back to server truth on failure
    }
    // Page Tracker notifications carry their own in-app link.
    if (item.link) {
      setOpen(false);
      router.push(item.link);
      return;
    }
    if (!item.ticketId) {
      setOpen(false);
      return;
    }
    // Deep link: resolve the ticket's board, then open the panel there
    setNavigatingId(item.id);
    try {
      const res = await fetch(`/api/tickets/${item.ticketId}`);
      if (res.ok) {
        const ticket = (await res.json()) as { boardId: string; href?: string };
        // The server's href: the board, or My Tasks when the board is closed to you.
        const href = ticket.href ?? `/board/${ticket.boardId}?ticket=${item.ticketId}`;
        setOpen(false);
        if (href.startsWith("/board/")) setOpenTicketId(item.ticketId);
        router.push(href);
      } else {
        setOpen(false);
        router.refresh();
      }
    } catch {
      setOpen(false);
      router.refresh();
    } finally {
      setNavigatingId(null);
    }
  };

  const handleMarkAll = async () => {
    const prev = items;
    const prevCount = unreadCount;
    setItems((prevItems) => prevItems.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    const res = await markAllNotificationsRead();
    if (!res.success) {
      setItems(prev);
      setUnreadCount(prevCount);
    }
  };

  return (
    <Popover
      label="Notifications"
      open={open}
      onOpenChange={handleOpen}
      className="w-[360px] max-w-[90vw] overflow-hidden flex flex-col"
      trigger={(props) => (
      <button
        {...props}
        className="relative w-8 h-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover transition-colors focus-visible:outline-none focus-visible:shadow-focus"
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
      >
        <Bell size={16} strokeWidth={2} />
        {unreadCount > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 bg-primary text-primary-foreground text-2xs font-semibold flex items-center justify-center rounded-full ring-2 ring-background tabular-nums">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>
      )}
    >
          <div className="flex items-center justify-between px-4 py-3 border-b border-surface-border">
            <h2 className="text-sm font-semibold text-foreground">
              Notifications
              {unreadCount > 0 && (
                <span className="ml-2 text-2xs font-bold bg-primary/15 text-primary px-1.5 py-0.5 rounded-full">
                  {unreadCount} new
                </span>
              )}
            </h2>
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAll}
                className="flex items-center gap-1 text-2xs font-medium text-muted-foreground hover:text-primary transition-colors"
              >
                <CheckCheck size={13} />
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-[380px] overflow-y-auto">
            {loading && items.length === 0 ? (
              <div className="flex items-center justify-center py-10 text-muted-foreground">
                <Loader2 size={18} className="animate-spin" />
              </div>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center py-10 px-6 text-center">
                <div className="w-10 h-10 rounded-full bg-surface-base flex items-center justify-center text-muted-foreground mb-3">
                  <Bell size={18} />
                </div>
                <p className="text-sm font-medium text-foreground">All caught up</p>
                <p className="text-xs text-muted-foreground mt-1">
                  When someone assigns you an issue or @mentions you, it will show up here.
                </p>
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleItemClick(item)}
                  className={`w-full text-left px-4 py-3 border-b border-surface-border last:border-0 hover:bg-surface-base transition-colors flex gap-3 ${
                    !item.isRead ? "bg-primary/[0.04]" : ""
                  }`}
                >
                  <div
                    className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0"
                    style={{ background: item.actor?.avatarColor ?? "#5B5FEF", color: avatarTextColor(item.actor?.avatarColor ?? "#5B5FEF") }}
                  >
                    {item.type === "MENTION" || item.type === "CHAT_MENTION" ? (
                      <AtSign size={14} />
                    ) : (
                      (item.actor?.displayName ?? "?").charAt(0).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground leading-snug">
                      {item.title}
                      {!item.isRead && (
                        <span className="ml-2 inline-block w-1.5 h-1.5 rounded-full bg-primary align-middle" />
                      )}
                    </p>
                    {item.body && (
                      <p className="text-xs text-muted-foreground leading-snug mt-0.5 line-clamp-2">
                        {item.body}
                      </p>
                    )}
                    <p className="text-2xs text-tertiary font-mono mt-1">
                      {timeAgoSafe(item.createdAt)}
                    </p>
                  </div>
                  {navigatingId === item.id && (
                    <Loader2 size={14} className="animate-spin text-primary flex-shrink-0 mt-1" />
                  )}
                </button>
              ))
            )}
          </div>
    </Popover>
  );
}
