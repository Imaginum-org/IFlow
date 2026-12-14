/**
 * Deleting a workspace (IFlow staff, /platform), as pure rules. Staff schedule it: the workspace
 * closes at once (nobody can sign in) and is deleted for good 30 days later, by the daily
 * clean-up (/api/cron/purge-workspaces) or by staff with "Delete now" once the date has passed.
 * Until then staff can cancel, which reopens it as it was.
 */
export const DELETION_GRACE_DAYS = 30;
const DAY = 86_400_000;

export function deletionDate(now: Date): Date {
  return new Date(now.getTime() + DELETION_GRACE_DAYS * DAY);
}

/** Deletion needs the workspace's handle typed exactly, so the wrong workspace can't be deleted by a slip. */
export function confirmationMatches(slug: string, typed: string | null | undefined): boolean {
  return typeof typed === "string" && typed.trim() === slug;
}

export type DeletionState = { status: string; deletionScheduledAt: Date | null };

/** "none" | "scheduled" (grace period running) | "due" (may be deleted now). */
export function deletionStage(org: DeletionState, now: Date): "none" | "scheduled" | "due" {
  if (!org.deletionScheduledAt || org.status !== "CLOSED") return "none";
  return org.deletionScheduledAt.getTime() <= now.getTime() ? "due" : "scheduled";
}

export function daysLeft(org: DeletionState, now: Date): number {
  if (!org.deletionScheduledAt) return 0;
  return Math.max(0, Math.ceil((org.deletionScheduledAt.getTime() - now.getTime()) / DAY));
}
