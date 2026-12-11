/**
 * Company admins may manage the people in their company, except IFlow staff
 * accounts (`User.isPlatformAdmin`). A staff account can open /platform over
 * every company, so letting a company Admin reset its password, change its
 * role or email, deactivate it or edit its board access would hand that Admin
 * a way to take it over (QA-02). Only staff may manage staff.
 *
 * Pure functions (no database) so the rule is unit tested; ./staff.ts applies it.
 */

export type StaffActor = { isPlatformAdmin: boolean };
export type StaffTarget = { isPlatformAdmin: boolean };

/** What a blocked admin sees. Deliberately plain: it doesn't confirm who is staff beyond "you can't change this account". */
export const STAFF_TARGET_ERROR = "This account is managed by IFlow staff and can't be changed here.";

/** May `actor` change another user's account (password, role, email, status, board access)? */
export function canManageTargetUser(actor: StaffActor, target: StaffTarget): boolean {
  if (!target.isPlatformAdmin) return true;
  return actor.isPlatformAdmin === true;
}

export class StaffTargetError extends Error {
  constructor(message = STAFF_TARGET_ERROR) {
    super(message);
    this.name = "StaffTargetError";
  }
}
