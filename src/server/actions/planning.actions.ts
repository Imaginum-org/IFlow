"use server";

/**
 * Jira's everyday issue fields that came with the "Jira basics" migration: the flag, the start
 * date, time tracking (estimate, remaining, work logs) and the release an issue ships in.
 * Every change needs access to the issue's board and is written to its activity.
 */
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logActivity } from "@/lib/activity";
import { assertTicketAccess, BoardAccessError, viewerOf } from "@/lib/authz/boards";
import { formatDuration, MAX_MINUTES } from "@/lib/time-tracking";
import { log, logId } from "@/lib/log";
import { z } from "zod";

type Result<T> = { success: true; data: T } | { success: false; error: string };

async function viewerFor(ticketId: string) {
  const session = await auth();
  if (!session?.user?.id) throw new BoardAccessError("Unauthorized");
  await assertTicketAccess(viewerOf(session.user), ticketId);
  return session.user;
}

const fail = (event: string, error: unknown, ticketId: string | undefined, message: string): { success: false; error: string } => {
  if (error instanceof BoardAccessError) return { success: false, error: error.message };
  log.error(event, { error, ticketId: logId(ticketId) });
  return { success: false, error: message };
};

const dayLabel = (d: Date | null) => (d ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(d) : undefined);

// ── Flag ─────────────────────────────────────────────────────────────────────────────────────

const flagSchema = z.object({ ticketId: z.string().cuid(), flagged: z.boolean() });

/** Flags an issue as impeded (or clears the flag). The card is highlighted while flagged. */
export async function setFlag(input: { ticketId: string; flagged: boolean }): Promise<Result<{ flagged: boolean }>> {
  try {
    const parsed = flagSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const user = await viewerFor(parsed.data.ticketId);
    const { ticketId, flagged } = parsed.data;
    await prisma.$transaction(async (tx) => {
      const before = await tx.ticket.findUnique({ where: { id: ticketId }, select: { flagged: true } });
      if (!before || before.flagged === flagged) return;
      await tx.ticket.update({ where: { id: ticketId }, data: { flagged, lastActivityAt: new Date() } });
      await logActivity(tx, { ticketId, userId: user.id, action: flagged ? "FLAGGED" : "UNFLAGGED" });
    });
    return { success: true, data: { flagged } };
  } catch (error) {
    return fail("ticket.flag_failed", error, input?.ticketId, "Couldn't change the flag");
  }
}

// ── Start date ───────────────────────────────────────────────────────────────────────────────

const startSchema = z.object({ ticketId: z.string().cuid(), startDate: z.string().datetime().nullable() });

/** When work is planned to start: the Timeline tab draws an issue from its start date to its due date. */
export async function setStartDate(input: { ticketId: string; startDate: string | null }): Promise<Result<{ startDate: string | null }>> {
  try {
    const parsed = startSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: "Pick a valid date" };
    const user = await viewerFor(parsed.data.ticketId);
    const { ticketId } = parsed.data;
    const startDate = parsed.data.startDate ? new Date(parsed.data.startDate) : null;
    await prisma.$transaction(async (tx) => {
      const before = await tx.ticket.findUnique({ where: { id: ticketId }, select: { startDate: true } });
      if (!before || (before.startDate?.getTime() ?? null) === (startDate?.getTime() ?? null)) return;
      await tx.ticket.update({ where: { id: ticketId }, data: { startDate, lastActivityAt: new Date() } });
      await logActivity(tx, { ticketId, userId: user.id, action: "START_DATE_CHANGED", fromValue: dayLabel(before.startDate), toValue: dayLabel(startDate) });
    });
    return { success: true, data: { startDate: startDate?.toISOString() ?? null } };
  } catch (error) {
    return fail("ticket.start_date_failed", error, input?.ticketId, "Couldn't change the start date");
  }
}

// ── Time tracking ────────────────────────────────────────────────────────────────────────────

const minutes = z.number().int().min(0).max(MAX_MINUTES, "That's longer than IFlow tracks");
const estimateSchema = z.object({ ticketId: z.string().cuid(), estimateMinutes: minutes.nullable(), remainingMinutes: minutes.nullable().optional() });

/** The original estimate and, optionally, the time remaining (null = estimate minus time logged). */
export async function setTimeEstimate(input: { ticketId: string; estimateMinutes: number | null; remainingMinutes?: number | null }): Promise<
  Result<{ estimateMinutes: number | null; remainingMinutes: number | null }>
> {
  try {
    const parsed = estimateSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const user = await viewerFor(parsed.data.ticketId);
    const { ticketId, estimateMinutes } = parsed.data;
    const out = await prisma.$transaction(async (tx) => {
      const before = await tx.ticket.findUnique({ where: { id: ticketId }, select: { estimateMinutes: true, remainingMinutes: true } });
      if (!before) throw new BoardAccessError("Issue not found");
      const remainingMinutes = parsed.data.remainingMinutes === undefined ? before.remainingMinutes : parsed.data.remainingMinutes;
      await tx.ticket.update({ where: { id: ticketId }, data: { estimateMinutes, remainingMinutes, lastActivityAt: new Date() } });
      if (before.estimateMinutes !== estimateMinutes) {
        await logActivity(tx, {
          ticketId,
          userId: user.id,
          action: "TIME_ESTIMATE_CHANGED",
          fromValue: before.estimateMinutes === null ? undefined : formatDuration(before.estimateMinutes),
          toValue: estimateMinutes === null ? undefined : formatDuration(estimateMinutes),
        });
      }
      return { estimateMinutes, remainingMinutes };
    });
    return { success: true, data: out };
  } catch (error) {
    return fail("ticket.estimate_failed", error, input?.ticketId, "Couldn't save the estimate");
  }
}

const logWorkSchema = z.object({
  ticketId: z.string().cuid(),
  minutes: minutes.min(1, "Log at least a minute"),
  startedAt: z.string().datetime().optional(),
  note: z.string().trim().max(500, "Keep the note under 500 characters").optional(),
  /** New time remaining; left out = reduce it by what was logged (when one was set). */
  remainingMinutes: minutes.nullable().optional(),
});

/** Logs time spent on an issue (Jira's "Log work"). */
export async function logWork(input: { ticketId: string; minutes: number; startedAt?: string; note?: string; remainingMinutes?: number | null }): Promise<
  Result<{ id: string; spentMinutes: number; remainingMinutes: number | null }>
> {
  try {
    const parsed = logWorkSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const user = await viewerFor(parsed.data.ticketId);
    const { ticketId, note } = parsed.data;
    const startedAt = parsed.data.startedAt ? new Date(parsed.data.startedAt) : new Date();
    if (startedAt.getTime() > Date.now() + 24 * 3600_000) return { success: false, error: "Work can't be logged for a future day" };
    const out = await prisma.$transaction(async (tx) => {
      const before = await tx.ticket.findUnique({ where: { id: ticketId }, select: { remainingMinutes: true } });
      if (!before) throw new BoardAccessError("Issue not found");
      const row = await tx.workLog.create({ data: { ticketId, userId: user.id, minutes: parsed.data.minutes, startedAt, note: note || null } });
      const remainingMinutes =
        parsed.data.remainingMinutes !== undefined
          ? parsed.data.remainingMinutes
          : before.remainingMinutes !== null
            ? Math.max(0, before.remainingMinutes - parsed.data.minutes)
            : null;
      await tx.ticket.update({ where: { id: ticketId }, data: { remainingMinutes, lastActivityAt: new Date() } });
      await logActivity(tx, { ticketId, userId: user.id, action: "WORK_LOGGED", toValue: formatDuration(parsed.data.minutes) });
      const spent = await tx.workLog.aggregate({ where: { ticketId }, _sum: { minutes: true } });
      return { id: row.id, spentMinutes: spent._sum.minutes ?? 0, remainingMinutes };
    });
    return { success: true, data: out };
  } catch (error) {
    return fail("ticket.log_work_failed", error, input?.ticketId, "Couldn't log the work");
  }
}

const deleteLogSchema = z.object({ workLogId: z.string().cuid() });

/** Removes a work log: the person who logged it, or an admin. */
export async function deleteWorkLog(input: { workLogId: string }): Promise<Result<{ spentMinutes: number }>> {
  try {
    const parsed = deleteLogSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const row = await prisma.workLog.findUnique({ where: { id: parsed.data.workLogId }, select: { id: true, ticketId: true, userId: true } });
    if (!row) return { success: false, error: "That work log no longer exists" };
    const user = await viewerFor(row.ticketId);
    if (row.userId !== user.id && user.role !== "ADMIN") return { success: false, error: "Only the person who logged it, or an admin, can remove it" };
    const spent = await prisma.$transaction(async (tx) => {
      await tx.workLog.delete({ where: { id: row.id } });
      return (await tx.workLog.aggregate({ where: { ticketId: row.ticketId }, _sum: { minutes: true } }))._sum.minutes ?? 0;
    });
    return { success: true, data: { spentMinutes: spent } };
  } catch (error) {
    return fail("ticket.work_log_delete_failed", error, undefined, "Couldn't remove the work log");
  }
}

// ── Release (fix version) ────────────────────────────────────────────────────────────────────

const fixVersionSchema = z.object({ ticketId: z.string().cuid(), versionId: z.string().cuid().nullable() });

/** The release an issue ships in: one of its board's versions that isn't archived, or none. */
export async function setFixVersion(input: { ticketId: string; versionId: string | null }): Promise<Result<{ fixVersion: { id: string; name: string; status: string } | null }>> {
  try {
    const parsed = fixVersionSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };
    const user = await viewerFor(parsed.data.ticketId);
    const { ticketId, versionId } = parsed.data;
    const out = await prisma.$transaction(async (tx) => {
      const ticket = await tx.ticket.findUnique({ where: { id: ticketId }, select: { boardId: true, fixVersion: { select: { id: true, name: true } } } });
      if (!ticket) throw new BoardAccessError("Issue not found");
      const version = versionId
        ? await tx.version.findFirst({ where: { id: versionId, boardId: ticket.boardId, status: { not: "ARCHIVED" } }, select: { id: true, name: true, status: true } })
        : null;
      if (versionId && !version) return { ok: false as const };
      if ((ticket.fixVersion?.id ?? null) === (version?.id ?? null)) return { ok: true as const, fixVersion: version };
      await tx.ticket.update({ where: { id: ticketId }, data: { fixVersionId: version?.id ?? null, lastActivityAt: new Date() } });
      await logActivity(tx, { ticketId, userId: user.id, action: "VERSION_CHANGED", fromValue: ticket.fixVersion?.name, toValue: version?.name });
      return { ok: true as const, fixVersion: version };
    });
    if (!out.ok) return { success: false, error: "That release isn't open on this board" };
    return { success: true, data: { fixVersion: out.fixVersion } };
  } catch (error) {
    return fail("ticket.fix_version_failed", error, input?.ticketId, "Couldn't change the release");
  }
}
