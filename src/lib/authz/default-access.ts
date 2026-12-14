/**
 * Default board access (Admin → Default board access): which boards a new person can open when
 * they join, and who a new board opens to when its creator picks nobody. Set per role:
 *
 *   ALL         every board (the v1 behaviour, and still the default);
 *   DEPARTMENT  boards of the person's department, plus General boards (meant for everyone);
 *   NONE        no boards: an admin gives access in People → Manage access.
 *
 * Admins see every board whatever the list says (board-policy.ts), so they always get ALL here,
 * which keeps their list complete should they ever stop being an admin.
 *
 * Pure: no database. The server code that applies it is in src/lib/default-access-db.ts.
 */
import type { BoardAccessDefault, Department, Role } from "@prisma/client";

export type AccessDefaults = { member: BoardAccessDefault; manager: BoardAccessDefault };
export const OPEN_DEFAULTS: AccessDefaults = { member: "ALL", manager: "ALL" };

export type Person = { id: string; role: Role; department: Department; isActive?: boolean };
export type BoardRef = { id: string; department: Department };

export const ACCESS_DEFAULT_LABEL: Record<BoardAccessDefault, string> = {
  ALL: "Every board",
  DEPARTMENT: "Their department's boards, and General boards",
  NONE: "No boards: an admin adds them",
};

export function defaultFor(role: Role, d: AccessDefaults): BoardAccessDefault {
  if (role === "ADMIN") return "ALL";
  return role === "MANAGER" ? d.manager : d.member;
}

/** Does a new person get this board by default? */
export function getsBoardByDefault(person: Pick<Person, "role" | "department">, board: Pick<BoardRef, "department">, d: AccessDefaults): boolean {
  switch (defaultFor(person.role, d)) {
    case "ALL":
      return true;
    case "NONE":
      return false;
    case "DEPARTMENT":
      return board.department === "GENERAL" || board.department === person.department;
  }
}

/** The boards a person joining now can open. */
export function defaultBoardIds(person: Pick<Person, "role" | "department">, boards: readonly BoardRef[], d: AccessDefaults): string[] {
  return boards.filter((b) => getsBoardByDefault(person, b, d)).map((b) => b.id);
}

/** Who a new board opens to when its creator picks nobody: active people the rule gives it to. */
export function defaultMemberIds(board: Pick<BoardRef, "department">, people: readonly Person[], d: AccessDefaults): string[] {
  return people.filter((p) => p.isActive !== false && getsBoardByDefault(p, board, d)).map((p) => p.id);
}
