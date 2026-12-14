import { prisma } from "@/lib/prisma";
import { log } from "@/lib/log";
import { usersWithTicketAccessWhere } from "@/lib/authz/board-policy";
import { issueKey } from "@/lib/board/keys";

/** Notification type for a board ticket handed to someone (Page Tracker uses WORK_ASSIGNED). */
export const TICKET_ASSIGNED = "TICKET_ASSIGNED";
/** Notification type for a change to an issue someone watches (W2). */
export const TICKET_UPDATED = "TICKET_UPDATED";

/**
 * Text for a notification or activity line: attached images become "[image]", whitespace collapses,
 * and it is cut to `max` characters.
 */
export function previewText(text: string, max: number): string {
  const flat = text
    .replace(/!\[[^\]\n]{0,120}\]\(https:\/\/[^\s)]+\)/g, "[image]")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** Changes to one issue within this window update the reader's unread notification instead of adding one. */
export const COALESCE_MS = 10 * 60 * 1000;

/**
 * Tells people they were just given a ticket. Fail-soft: an error here is
 * logged and never undoes or fails the assignment itself.
 *
 * No board-access filter is needed: assignees can always open their own
 * ticket (src/lib/authz/board-policy.ts), and new assignees are checked for
 * board access before they are saved.
 */
export async function notifyTicketAssigned(opts: {
  ticket: { id: string; title: string };
  userIds: readonly string[];
  actor: { id: string; name: string };
}): Promise<void> {
  const ids = Array.from(new Set(opts.userIds)).filter((id) => id && id !== opts.actor.id);
  if (ids.length === 0) return;
  try {
    const [recipients, link] = await Promise.all([
      prisma.user.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true } }),
      browseLink(opts.ticket.id),
    ]);
    if (recipients.length === 0) return;
    await prisma.notification.createMany({
      data: recipients.map((r) => ({
        userId: r.id,
        actorId: opts.actor.id,
        type: TICKET_ASSIGNED,
        title: `${opts.actor.name} assigned you an issue`,
        body: opts.ticket.title.slice(0, 200),
        ticketId: opts.ticket.id,
        link,
      })),
    });
  } catch (error) {
    log.error("ticket.assign_notify_failed", { error, ticketId: opts.ticket.id });
  }
}

/** /browse/DEV-42 for a ticket, or null if it's gone. */
async function browseLink(ticketId: string): Promise<string | null> {
  const t = await prisma.ticket.findUnique({ where: { id: ticketId }, select: { number: true, board: { select: { key: true } } } });
  return t ? `/browse/${issueKey(t.board.key, t.number)}` : null;
}

/**
 * Adds people as watchers of an issue (creator, assignees, commenters are added this way).
 * Inactive people are skipped. Fail-soft: never breaks the action that called it.
 */
export async function addWatchers(ticketId: string, userIds: readonly (string | null | undefined)[]): Promise<void> {
  const ids = Array.from(new Set(userIds.filter((x): x is string => !!x)));
  if (ids.length === 0) return;
  try {
    const active = await prisma.user.findMany({ where: { id: { in: ids }, isActive: true }, select: { id: true } });
    if (active.length === 0) return;
    await prisma.ticketWatcher.createMany({ data: active.map((u) => ({ ticketId, userId: u.id })), skipDuplicates: true });
  } catch (error) {
    log.error("ticket.watch_add_failed", { error, ticketId });
  }
}

/**
 * Tells an issue's watchers what changed (W2): moves, assignments, comments, priority and due
 * date changes. Recipients are active watchers who can still open the issue, never the person
 * who made the change, and not the people `skip` lists (already told, e.g. @mentioned or just
 * assigned). A watcher who still has an unread note about this issue from the last
 * COALESCE_MS gets that note updated instead of a new one, so dragging a card around doesn't
 * flood anyone. Fail-soft: errors are logged and never fail the change itself.
 *
 * `summary` reads after the actor's name and the key: "moved DEV-4 to Done" → pass
 * `(key) => \`moved ${key} to Done\``.
 */
export async function notifyTicket(opts: {
  ticketId: string;
  /** id null: an integration ("GitHub"), not a person. */
  actor: { id: string | null; name: string };
  summary: (key: string) => string;
  body?: string;
  commentId?: string;
  skip?: readonly string[];
}): Promise<void> {
  try {
    const ticket = await prisma.ticket.findUnique({
      where: { id: opts.ticketId },
      select: { id: true, boardId: true, title: true, number: true, board: { select: { key: true } } },
    });
    if (!ticket) return;
    const skip = new Set([opts.actor.id, ...(opts.skip ?? [])]);
    const recipients = await prisma.user.findMany({
      where: {
        isActive: true,
        watching: { some: { ticketId: ticket.id } },
        ...usersWithTicketAccessWhere({ id: ticket.id, boardId: ticket.boardId }),
      },
      select: { id: true },
    });
    const ids = recipients.map((r) => r.id).filter((id) => !skip.has(id));
    if (ids.length === 0) return;

    const key = issueKey(ticket.board.key, ticket.number);
    const now = new Date();
    const note = {
      actorId: opts.actor.id,
      title: `${opts.actor.name} ${opts.summary(key)}`.slice(0, 200),
      body: (opts.body ?? ticket.title).slice(0, 240),
      commentId: opts.commentId ?? null,
      link: `/browse/${key}`,
    };
    const recent = await prisma.notification.findMany({
      where: { userId: { in: ids }, ticketId: ticket.id, type: TICKET_UPDATED, isRead: false, createdAt: { gte: new Date(now.getTime() - COALESCE_MS) } },
      select: { id: true, userId: true },
    });
    const refreshed = new Set(recent.map((n) => n.userId));
    if (recent.length > 0) {
      await prisma.notification.updateMany({ where: { id: { in: recent.map((n) => n.id) } }, data: { ...note, createdAt: now } });
    }
    const fresh = ids.filter((id) => !refreshed.has(id));
    if (fresh.length > 0) {
      await prisma.notification.createMany({
        data: fresh.map((userId) => ({ ...note, userId, type: TICKET_UPDATED, ticketId: ticket.id })),
      });
    }
  } catch (error) {
    log.error("ticket.watch_notify_failed", { error, ticketId: opts.ticketId });
  }
}
