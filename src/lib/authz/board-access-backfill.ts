/**
 * Plans the one-time board-access backfill (scripts/db/backfill-board-access.ts).
 *
 * Before v1 enforced board access, everyone could open every board, so access
 * lists were never needed to be complete: boards created from "New project"
 * and people added by username got no access rows. This computes, per company,
 * who would lose access once enforcement is on, and what to grant.
 *
 * Modes:
 *  - "safe" (default): grant a missing pair when
 *      (a) the board's list has no active member (it was never curated), or
 *      (b) the person has no board at all (added before lists were filled), or
 *      (c) the person has used the board (created, is assigned to, commented on
 *          or has activity on one of its tickets).
 *    Pairs an admin deliberately left out (list curated, person not using the
 *    board) stay denied and are reported for review.
 *  - "all": grant every missing pair: exactly what people can open today.
 *
 * Pure: no database access, unit-tested in board-access-backfill.test.ts.
 */
import type { Role } from "@prisma/client";
import { bypassesBoardAcl } from "./board-policy";

export type BackfillMode = "safe" | "all";
export type BackfillUser = { id: string; role: Role; isActive: boolean };
export type BackfillBoard = { id: string; memberIds: readonly string[] };
export type BackfillGrant = { boardId: string; userId: string; reason: "uncurated-board" | "no-boards" | "used" | "all" };

export type BackfillPlan = {
  /** Active people subject to access lists (admins excluded). */
  usersChecked: number;
  boards: number;
  /** (board, person) pairs that are open today but would be denied once enforced. */
  wouldLose: number;
  grants: BackfillGrant[];
  /** Pairs still denied after this plan (deliberate restrictions), per person. */
  stillDenied: Map<string, string[]>;
};

export function planBoardAccessBackfill(input: {
  users: readonly BackfillUser[];
  boards: readonly BackfillBoard[];
  /** userId → ids of boards the person has used. */
  usage: ReadonlyMap<string, ReadonlySet<string>>;
  mode: BackfillMode;
}): BackfillPlan {
  const subject = input.users.filter((u) => u.isActive && !bypassesBoardAcl(u.role));
  const activeIds = new Set(input.users.filter((u) => u.isActive).map((u) => u.id));
  const members = new Map(input.boards.map((b) => [b.id, new Set(b.memberIds)]));
  const uncurated = new Set(input.boards.filter((b) => !b.memberIds.some((id) => activeIds.has(id))).map((b) => b.id));

  let wouldLose = 0;
  const grants: BackfillGrant[] = [];
  const stillDenied = new Map<string, string[]>();

  for (const u of subject) {
    const hasAny = input.boards.some((b) => members.get(b.id)!.has(u.id));
    const used = input.usage.get(u.id);
    for (const b of input.boards) {
      if (members.get(b.id)!.has(u.id)) continue;
      wouldLose++;
      let reason: BackfillGrant["reason"] | null = null;
      if (input.mode === "all") reason = "all";
      else if (uncurated.has(b.id)) reason = "uncurated-board";
      else if (!hasAny) reason = "no-boards";
      else if (used?.has(b.id)) reason = "used";
      if (reason) grants.push({ boardId: b.id, userId: u.id, reason });
      else stillDenied.set(u.id, [...(stillDenied.get(u.id) ?? []), b.id]);
    }
  }
  return { usersChecked: subject.length, boards: input.boards.length, wouldLose, grants, stillDenied };
}
