"use server";

import { auth } from "@/lib/auth";
import type { Prisma } from "@prisma/client";
import { TOOLS } from "@/lib/tools";
import { prisma } from "@/lib/prisma";
import { isId } from "@/lib/validators";
import { log, logId } from "@/lib/log";

type Result<T> = { success: true; data: T } | { success: false; error: string };

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  ticketId: string | null;
  commentId: string | null;
  /** In-app deep link (Page Tracker notifications). */
  link: string | null;
  isRead: boolean;
  createdAt: Date;
  actor: { id: string; displayName: string; avatarColor: string } | null;
}

/**
 * The person's notifications, without those that lead into a tool an admin turned off for them.
 * They are kept, so they are back if the tool is turned on again.
 */
function mine(user: { id: string; role: string; toolsOff: readonly string[] }): Prisma.NotificationWhereInput {
  const closed = user.role === "ADMIN" ? [] : TOOLS.filter((t) => user.toolsOff.includes(t.key));
  if (closed.length === 0) return { userId: user.id };
  // Spelled out for null: in SQL, NOT (link LIKE …) is never true for a notification without a link.
  return { userId: user.id, OR: [{ link: null }, { AND: closed.map((t) => ({ NOT: { link: { startsWith: t.path } } })) }] };
}

/** Latest notifications for the current user (scrollable dropdown source). */
export async function getNotifications(input?: {
  limit?: number;
}): Promise<Result<{ items: NotificationItem[]; unreadCount: number }>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };

    const limit = Math.min(Math.max(input?.limit ?? 30, 1), 100);

    const actorSelect = { select: { id: true, displayName: true, avatarColor: true } } as const;
    const loadItems = async (): Promise<NotificationItem[]> => {
      try {
        return await prisma.notification.findMany({
          where: mine(session.user),
          include: { actor: actorSelect },
          orderBy: { createdAt: "desc" },
          take: limit,
        });
      } catch (e) {
        // Page Tracker migration (Notification.link) not applied yet: keep @mentions working.
        if ((e as { code?: string })?.code !== "P2022") throw e;
        const rows = await prisma.notification.findMany({
          where: { userId: session.user.id },
          select: {
            id: true, type: true, title: true, body: true, ticketId: true, commentId: true,
            isRead: true, createdAt: true, actor: actorSelect,
          },
          orderBy: { createdAt: "desc" },
          take: limit,
        });
        return rows.map((r) => ({ ...r, link: null }));
      }
    };

    const [items, unreadCount] = await Promise.all([
      loadItems(),
      prisma.notification.count({
        where: { ...mine(session.user), isRead: false },
      }),
    ]);

    return { success: true, data: { items, unreadCount } };
  } catch (error) {
    // Table may not exist until the additive migration is applied — fail soft
    // so the navbar never breaks for the team.
    log.error("notification.list_failed", { error });
    return { success: true, data: { items: [], unreadCount: 0 } };
  }
}

export async function markNotificationRead(input: {
  notificationId: string;
}): Promise<Result<void>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };
    if (!isId(input?.notificationId)) return { success: false, error: "Notification not found" };

    await prisma.notification.updateMany({
      where: { id: input.notificationId, userId: session.user.id },
      data: { isRead: true },
    });
    return { success: true, data: undefined };
  } catch (error) {
    log.error("notification.mark_read_failed", { error, notificationId: logId(input?.notificationId) });
    return { success: false, error: "Failed to mark notification" };
  }
}

export async function markAllNotificationsRead(): Promise<Result<void>> {
  try {
    const session = await auth();
    if (!session?.user?.id) return { success: false, error: "Unauthorized" };

    await prisma.notification.updateMany({
      where: { ...mine(session.user), isRead: false },
      data: { isRead: true },
    });
    return { success: true, data: undefined };
  } catch (error) {
    log.error("notification.mark_all_read_failed", { error });
    return { success: false, error: "Failed to mark notifications" };
  }
}
